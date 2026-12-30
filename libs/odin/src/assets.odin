package pixora

import "base:runtime"

// A path is interpreted by the host. Embedded bytes are borrowed for the registry's lifetime.
Asset_Source :: union {
	string,
	[]byte,
}

// Selects the platform-free decoder for an asset.
Asset_Kind :: enum {
	Bytes,
	Texture,
	Font,
	Spritesheet,
	Sound,
}

// Named assets use one source each. A spritesheet source supplies the atlas image.
Asset_Definition :: struct {
	name: string,
	kind: Asset_Kind,
	source: Asset_Source,
	frames: []Sheet_Frame,
	animations: []Sheet_Animation,
	decode_sound: proc(asset: ^Sound_Asset, owner: Scope, bytes: []byte, allocator: runtime.Allocator) -> Asset_Status,
}

// Names a group of assets, with repeated keys counted once.
Asset_Bundle :: struct {
	name: string,
	keys: []string,
}

// The registry borrows the manifest, including names and spritesheet metadata.
Asset_Manifest :: struct {
	assets: []Asset_Definition,
	bundles: []Asset_Bundle,
}

// Pending is used by asynchronous readers. Ready means the asset or entire lease is usable.
Asset_Status :: enum {
	Idle,
	Pending,
	Ready,
	Cancelled,
	Closed,
	Invalid_Manifest,
	Unknown_Name,
	Busy,
	Read_Failed,
	Malformed,
	Out_Of_Memory,
}

// The reader allocates bytes with this allocator on success. The registry then owns them.
Asset_Read :: struct {
	allocator: runtime.Allocator,
	bytes: []byte,
	started: bool,
}

// Poll receives the same read record until it completes. Cancel only receives pending reads.
Asset_Reader :: struct {
	poll: proc(path: string, read: ^Asset_Read) -> Asset_Status,
	cancel: proc(read: ^Asset_Read),
}

// A game-owned registry. Keep its address and manifest stable until its scope closes.
Asset_Registry :: struct {
	scope: Scope,
	reader: Asset_Reader,
	allocator: runtime.Allocator,
	names: map[string]^Asset_Entry,
	bundles: []Asset_Bundle,
	entries: []Asset_Entry,
}

// The latest observed state of one load. Failed names identify the asset that caused a rollback.
Asset_Result :: struct {
	status: Asset_Status,
	progress: f32,
	failed_name: string,
}

// Holds a single asset or a whole bundle until unload or owner disposal. Keep its address stable.
Asset_Lease :: struct {
	result: Asset_Result,
	scope: Scope,
	closing: Registration,
	entries: []^Asset_Entry,
	names: []string,
	registry: ^Asset_Registry,
}

@(private)
Asset_Entry :: struct {
	definition: Asset_Definition,
	scope: Scope,
	status: Asset_Status,
	claims: int,
	read: Asset_Read,
	texture: Texture,
	font: Font,
	sheet: Spritesheet,
	sound: Sound_Asset,
	bytes: []byte,
}

@(private)
asset_name :: proc(registry: ^Asset_Registry, name: string) -> ^Asset_Entry {
	return registry.names[name]
}

// Builds the named registry, rejecting duplicate or empty names and unknown bundle members.
asset_registry_init :: proc(
	registry: ^Asset_Registry,
	owner: Scope,
	manifest: Asset_Manifest,
	reader: Asset_Reader = {},
) -> Asset_Status {
	if disposed(owner) { return .Closed }

	if !disposed(registry.scope) { return .Busy }

	scope := create_child(owner)
	allocator := context.allocator

	registry^ = {
		scope = scope,
		reader = reader,
		allocator = allocator,
		names = make(map[string]^Asset_Entry, len(manifest.assets), allocator),
		bundles = manifest.bundles,
		entries = make([]Asset_Entry, len(manifest.assets), allocator),
	}
	on_destroy(scope, registry, asset_registry_release)

	if asset_register(registry, manifest.assets) && asset_bundles_valid(registry) { return .Ready }

	dispose(scope)

	return .Invalid_Manifest
}

@(private)
asset_register :: proc(registry: ^Asset_Registry, definitions: []Asset_Definition) -> bool {
	for def, i in definitions {
		if def.name == "" || def.name in registry.names || def.source == nil { return false }

		if def.kind == .Sound && def.decode_sound == nil { return false }

		entry := &registry.entries[i]

		entry.definition = def
		registry.names[def.name] = asset_alias(registry, i)
	}

	return true
}

@(private)
asset_alias :: proc(registry: ^Asset_Registry, index: int) -> ^Asset_Entry {
	entry := &registry.entries[index]
	def := entry.definition

	if def.kind == .Spritesheet { return entry }

	path, is_path := def.source.(string)

	if !is_path { return entry }

	for &other in registry.entries[:index] {
		other_path, other_is_path := other.definition.source.(string)

		if other_is_path && other.definition.kind == def.kind && other_path == path {
			return asset_name(registry, other.definition.name)
		}
	}

	return entry
}

@(private)
asset_bundles_valid :: proc(registry: ^Asset_Registry) -> bool {
	for bundle, i in registry.bundles {
		if bundle.name == "" { return false }

		for previous in registry.bundles[:i] {
			if previous.name == bundle.name { return false }
		}
		for key in bundle.keys {
			if key not_in registry.names { return false }
		}
	}

	return true
}

@(private)
asset_registry_release :: proc(registry: ^Asset_Registry) {
	delete(registry.names)
	delete(registry.entries, registry.allocator)
	registry^ = {}
}

// Reports whether the manifest declares this asset name.
asset_has :: proc(registry: ^Asset_Registry, name: string) -> bool {
	return name in registry.names
}

// Begins a scope-owned load of one name. Poll pending leases in the game loop or scene preparation.
asset_load :: proc(registry: ^Asset_Registry, lease: ^Asset_Lease, owner: Scope, name: string) -> Asset_Result {
	keys := [1]string{name}

	return asset_begin(registry, lease, owner, keys[:])
}

// Begins a scope-owned load of every distinct asset in a bundle.
asset_load_bundle :: proc(registry: ^Asset_Registry, lease: ^Asset_Lease, owner: Scope, name: string) -> Asset_Result {
	if !disposed(lease.scope) { return {status = .Busy} }

	for bundle in registry.bundles {
		if bundle.name == name { return asset_begin(registry, lease, owner, bundle.keys) }
	}

	lease.result = {
		status = .Unknown_Name,
		failed_name = name,
	}

	return lease.result
}

@(private)
asset_begin :: proc(registry: ^Asset_Registry, lease: ^Asset_Lease, owner: Scope, keys: []string) -> Asset_Result {
	if !disposed(lease.scope) { return {status = .Busy} }

	if disposed(registry.scope) || disposed(owner) {
		lease.result = {
			status = .Closed,
		}

		return lease.result
	}

	for name in keys {
		if name not_in registry.names {
			lease.result = {
				status = .Unknown_Name,
				failed_name = name,
			}

			return lease.result
		}
	}

	lease^ = {
		result = {status = .Pending},
		scope = create_child(registry.scope),
		registry = registry,
		entries = make([]^Asset_Entry, len(keys), registry.allocator),
		names = make([]string, len(keys), registry.allocator),
	}
	copy(lease.names, keys)
	lease.closing = on_destroy(owner, lease, asset_unload)
	on_destroy(lease.scope, lease, asset_release_lease)
	count := 0

	for name in keys {
		entry := asset_name(registry, name)

		if asset_retained(lease.entries[:count], entry) { continue }

		entry.claims += 1
		lease.entries[count] = entry
		count += 1
	}

	return asset_poll(lease)
}

// Advances the host reads and decoding. Any failure rolls back this lease's claims.
asset_poll :: proc(lease: ^Asset_Lease) -> Asset_Result {
	if lease.result.status != .Pending { return lease.result }

	ready, count := 0, 0

	for entry in lease.entries {
		if entry == nil { break }

		count += 1
		status := asset_advance(lease.registry, entry)

		#partial switch status {
		case .Ready:
			ready += 1
		case .Pending:
		case:
			lease.result.status = status
			lease.result.failed_name = asset_requested_name(lease, entry)
			dispose(lease.scope)

			return lease.result
		}
	}

	if ready == count {
		lease.result = {.Ready, 1, ""}
	} else {
		lease.result.progress = f32(ready) / f32(count)
	}

	return lease.result
}

@(private)
asset_requested_name :: proc(lease: ^Asset_Lease, entry: ^Asset_Entry) -> string {
	for name in lease.names {
		if asset_name(lease.registry, name) == entry { return name }
	}

	return ""
}

// A decoded asset borrowed while a ready lease holds it. A missing or unretained name yields nil.
Asset_Value :: union {
	[]byte,
	^Texture,
	^Font,
	^Spritesheet,
	Sound_Asset,
}

// Looks up a decoded asset by name within a ready lease.
asset_get :: proc(lease: ^Asset_Lease, name: string) -> Asset_Value {
	if disposed(lease.scope) || lease.result.status != .Ready || !asset_named_in(lease.names, name) { return nil }

	entry := asset_name(lease.registry, name)

	switch entry.definition.kind {
	case .Bytes:
		return entry.bytes
	case .Texture:
		return &entry.texture
	case .Font:
		return &entry.font
	case .Spritesheet:
		return &entry.sheet
	case .Sound:
		return entry.sound
	}

	return nil
}

// Releases this lease. The final release cancels pending I/O and disposes decoded resources.
asset_unload :: proc(lease: ^Asset_Lease) {
	dispose(lease.scope)
}

@(private)
asset_release_lease :: proc(lease: ^Asset_Lease) {
	registry := lease.registry

	entries, names := lease.entries, lease.names

	unregister(lease.closing)
	lease.entries, lease.names, lease.registry = nil, nil, nil

	#partial switch lease.result.status {
	case .Pending:
		lease.result.status = .Cancelled
	case .Ready:
		lease.result.status = .Closed
	case:
	}

	for entry in entries {
		if entry == nil { break }

		entry.claims -= 1

		if entry.claims == 0 { asset_release_entry(registry, entry) }
	}
	delete(entries, registry.allocator)
	delete(names, registry.allocator)
}

@(private)
asset_advance :: proc(registry: ^Asset_Registry, entry: ^Asset_Entry) -> Asset_Status {
	if entry.status != .Idle && entry.status != .Pending { return entry.status }

	switch source in entry.definition.source {
	case string:
		entry.status = asset_read_path(registry, entry, source)
	case []byte:
		entry.status = asset_decode(registry, entry, source)
	}

	return entry.status
}

@(private)
asset_read_path :: proc(registry: ^Asset_Registry, entry: ^Asset_Entry, path: string) -> Asset_Status {
	if path == "" || registry.reader.poll == nil { return .Read_Failed }

	entry.read.allocator = registry.allocator
	status := registry.reader.poll(path, &entry.read)

	if status != .Ready { return status }

	return asset_decode(registry, entry, entry.read.bytes)
}

@(private)
asset_release_entry :: proc(registry: ^Asset_Registry, entry: ^Asset_Entry) {
	if entry.status == .Pending && registry.reader.cancel != nil { registry.reader.cancel(&entry.read) }

	sound_lifetime := entry.sound.lifetime

	dispose(entry.scope)
	asset_free_pixels(&entry.texture)
	delete(entry.read.bytes, registry.allocator)

	entry^ = {
		definition = entry.definition,
	}
	dispose(sound_lifetime)
}

@(private)
asset_retained :: proc(entries: []^Asset_Entry, entry: ^Asset_Entry) -> bool {
	for existing in entries {
		if existing == entry { return true }
	}

	return false
}

@(private)
asset_named_in :: proc(names: []string, name: string) -> bool {
	for candidate in names {
		if candidate == name { return true }
	}

	return false
}
