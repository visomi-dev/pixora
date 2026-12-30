package harbor

WIDTH :: 420
HEIGHT :: 740
SHIP_Y :: 592
BREACH_Y :: 552
STARTING_LIVES :: 3

Kind :: enum {
	Lantern,
	Splitter,
	Ember,
	Shard,
	Spark,
	Pulse,
}

Arrival :: struct {
	x, curve: f64,
	kind: Kind,
}

Wave :: struct {
	name: string,
	speed: f64,
	arrivals: []Arrival,
}

waves := [?]Wave {
	{
		"The Drift",
		78,
		{{156, 42, .Lantern}, {263, -48, .Lantern}, {115, 57, .Splitter}, {292, -45, .Lantern}, {208, 48, .Splitter}},
	},
	{
		"Ember Tide",
		91,
		{
			{282, -65, .Ember},
			{98, 53, .Lantern},
			{287, 45, .Splitter},
			{180, -45, .Ember},
			{118, 58, .Splitter},
			{251, -45, .Ember},
		},
	},
	{
		"Glass Current",
		104,
		{
			{111, 72, .Splitter},
			{304, -78, .Ember},
			{171, -47, .Ember},
			{254, 46, .Splitter},
			{101, 58, .Lantern},
			{315, -68, .Splitter},
			{207, 52, .Ember},
		},
	},
}
