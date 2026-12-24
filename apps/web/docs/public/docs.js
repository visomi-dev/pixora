(() => {
  const root = document.documentElement;
  const indexUrl = document.currentScript.dataset.index;
  const formKey = 'pixora.docs.form';
  let storage;
  let savedForm;

  try {
    storage = window.localStorage;
    savedForm = storage.getItem(formKey);
  } catch {
    // The selector still works when storage is unavailable.
  }

  function setForm(value) {
    root.dataset.form = value === 'class' ? 'class' : 'function';
    for (const button of document.querySelectorAll('[data-form-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.formChoice === root.dataset.form));
    }
  }

  function rank(item, query) {
    const title = item.t.toLowerCase();
    const bonus = item.s === 'Heading' ? 0 : 1;
    const matches = [title === query, title.startsWith(query), title.includes(query)];
    const weight = [8, 4, 2][matches.indexOf(true)] ?? 0;

    return weight + bonus - title.length / 100;
  }

  function mountExamples() {
    const stages = document.querySelectorAll('.sample-stage');

    if (!stages.length) {
      return;
    }

    const nearby = new Set();

    function load(stage) {
      const frame = stage.querySelector('iframe');
      const src = (root.dataset.form === 'class' && frame.dataset.classSrc) || frame.dataset.src;

      if (frame.getAttribute('src') === src) {
        return;
      }

      // A fresh frame starts at this URL without adding a Back entry to the guide.
      const next = frame.cloneNode(false);

      next.src = src;
      frame.replaceWith(next);
    }

    const visibility = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) {
          if (isIntersecting) {
            nearby.add(target);
            load(target);
          } else {
            nearby.delete(target);
          }
        }
      },
      { rootMargin: '200px 0px' },
    );
    const form = new MutationObserver(() => nearby.forEach(load));

    stages.forEach((stage) => visibility.observe(stage));
    form.observe(root, { attributeFilter: ['data-form'] });
    window.addEventListener('pagehide', (event) => {
      if (event.persisted) {
        return;
      }

      visibility.disconnect();
      form.disconnect();
    });
  }

  setForm(savedForm);
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      setForm(savedForm);
      mountExamples();
      const copyStatus = document.querySelector('[data-copy-status]');
      const menu = document.querySelector('#menu');
      const search = document.querySelector('#search');
      const input = search.querySelector('input');
      const results = search.querySelector('.hits');
      const status = search.querySelector('[role="status"]');
      const menuOpen = document.querySelector('[data-menu-open]');
      const searchOpen = document.querySelector('[data-search-open]');
      const tabs = [...menu.querySelectorAll('[role="tab"]')];
      let index;
      let indexRequest;
      let hits = [];
      let active = -1;
      const copyTimers = new WeakMap();

      function chooseTab(tab) {
        for (const choice of tabs) {
          const selected = choice === tab;

          choice.setAttribute('aria-selected', String(selected));
          choice.tabIndex = selected ? 0 : -1;
          document.getElementById(choice.getAttribute('aria-controls')).hidden = !selected;
        }
      }

      menuOpen.addEventListener('click', () => menu.showModal());
      for (const tab of tabs) {
        tab.addEventListener('click', () => chooseTab(tab));
        tab.addEventListener('keydown', (event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            return;
          }

          event.preventDefault();
          const edge = { Home: tabs[0], End: tabs.at(-1) };
          const next = edge[event.key] ?? tabs.find((choice) => choice !== tab);

          chooseTab(next);
          next.focus();
        });
      }

      function selectHit(position, scroll = false) {
        active = position;
        for (const [i, option] of [...results.children].entries()) {
          option.setAttribute('aria-selected', String(i === active));
        }
        const option = results.children[active];

        if (option) {
          input.setAttribute('aria-activedescendant', option.id);

          if (scroll) {
            option.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }
        } else {
          input.removeAttribute('aria-activedescendant');
        }
      }

      function renderResults() {
        const text = input.value.trim();
        const query = text.toLowerCase();
        const words = query.split(/\s+/);

        const entries = index ?? [];

        hits = query
          ? entries
              .filter(({ t, d, s }) => words.every((word) => `${t} ${d} ${s}`.toLowerCase().includes(word)))
              .sort((a, b) => rank(b, query) - rank(a, query))
              .slice(0, 14)
          : entries.filter(({ s }) => s === 'Guide');
        results.replaceChildren(
          ...hits.map(({ t, d, s, api }, i) => {
            const option = document.createElement('li');

            option.id = `search-result-${i}`;
            option.setAttribute('role', 'option');
            const title = document.createElement(api ? 'code' : 'span');
            const category = document.createElement('em');
            const detail = document.createElement('small');

            title.textContent = t;
            category.textContent = s;
            detail.textContent = d;
            option.append(category, title, detail);
            option.addEventListener('click', () => openHit(hits[i]));

            return option;
          }),
        );
        input.setAttribute('aria-expanded', String(hits.length > 0));
        selectHit(hits.length ? 0 : -1);
        search.scrollTop = 0;

        if (index) {
          status.textContent = hits.length
            ? ''
            : `Nothing matches “${text}”. Try a class name such as Button, or a topic such as layout.`;
        } else {
          status.textContent = 'Loading search…';
        }
      }

      function openHit({ href }) {
        search.close();
        const url = new URL(href, location.href);
        const isCurrentPage = url.pathname === location.pathname;

        location.assign(url);

        if (!isCurrentPage || !url.hash) {
          return;
        }

        const heading = document.getElementById(decodeURIComponent(url.hash.slice(1)));

        if (!heading) {
          return;
        }

        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }

      async function openSearch() {
        if (menu.open) {
          menu.close();
        }

        if (!search.open) {
          search.showModal();
        }

        input.focus();
        renderResults();

        if (index) {
          return;
        }

        indexRequest ??= fetch(indexUrl).then((response) => {
          if (!response.ok) {
            throw new Error('Search index unavailable');
          }

          return response.json();
        });

        try {
          const data = await indexRequest;

          index = data;
          renderResults();
        } catch {
          indexRequest = undefined;
          status.textContent = 'Search could not load. Close and reopen search to try again.';
        }
      }

      searchOpen.addEventListener('click', openSearch);
      input.addEventListener('input', () => {
        if (index || indexRequest) {
          renderResults();
        }
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          search.close();

          return;
        }

        if (!hits.length) {
          return;
        }

        if (event.key === 'Enter') {
          event.preventDefault();
          openHit(hits[active]);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const step = event.key === 'ArrowDown' ? 1 : -1;

          selectHit((active + step + hits.length) % hits.length, true);
        }
      });

      for (const [dialog, opener] of [
        [menu, menuOpen],
        [search, searchOpen],
      ]) {
        dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
        let backdrop = false;

        dialog.addEventListener('pointerdown', (event) => {
          backdrop = event.target === dialog;
        });
        dialog.addEventListener('click', (event) => {
          if (!(backdrop && event.target === dialog)) {
            return;
          }

          const bounds = dialog.getBoundingClientRect();

          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          ) {
            dialog.close();
          }
        });
        dialog.addEventListener('close', () => {
          if (dialog.contains(document.activeElement) || document.activeElement === document.body) {
            opener.focus();
          }
        });
      }

      document.addEventListener('keydown', (event) => {
        const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
        const slash =
          event.key === '/' &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey &&
          !event.target.closest('input, textarea, select, [contenteditable]') &&
          !menu.open;

        if (!(shortcut || slash)) {
          return;
        }

        event.preventDefault();
        openSearch();
      });

      window.addEventListener('storage', (event) => {
        if (event.storageArea === storage && (event.key === formKey || event.key === null)) {
          setForm(event.newValue);
        }
      });

      document.addEventListener('click', async (event) => {
        const target = event.target.closest('button');

        if (target?.matches('[data-form-choice]')) {
          const top = target.getBoundingClientRect().top;
          const form = target.dataset.formChoice;

          setForm(form);
          window.scrollBy({ top: target.getBoundingClientRect().top - top, behavior: 'instant' });

          try {
            storage?.setItem(formKey, form);
          } catch {
            // The choice remains active on this page.
          }
        }

        if (target?.matches('[data-copy]')) {
          const figure = target.closest('figure');
          const selected = figure.querySelector(`[data-sample-form="${root.dataset.form}"]`) ?? figure;
          const code = selected.querySelector('pre code');

          copyStatus.textContent = '';
          clearTimeout(copyTimers.get(target));

          try {
            await navigator.clipboard.writeText(code.textContent.trimEnd());

            target.textContent = 'Copied';
            copyStatus.textContent = 'Code copied to clipboard.';
            const timer = setTimeout(() => {
              target.textContent = 'Copy';
            }, 1800);

            copyTimers.set(target, timer);
          } catch {
            copyStatus.textContent = 'Copy failed. Select and copy the code manually.';
          }
        }

        if (event.target.closest('.here a')) {
          document.querySelector('.here').open = false;
        }
      });

      const links = [...document.querySelectorAll('.toc a')];
      const headings = [...new Set(links.map((link) => link.hash))]
        .map((hash) => document.getElementById(decodeURIComponent(hash.slice(1))))
        .filter(Boolean);
      const currentHeading = document.querySelector('[data-current-heading]');

      function updateOutline() {
        const current = headings.findLast((heading) => heading.getBoundingClientRect().top <= 128);

        for (const link of links) {
          const selected = decodeURIComponent(link.hash.slice(1)) === current?.id;

          if (selected) {
            link.setAttribute('aria-current', 'location');
          } else {
            link.removeAttribute('aria-current');
          }
        }

        if (currentHeading) {
          currentHeading.textContent =
            links.find((link) => link.hasAttribute('aria-current'))?.textContent ?? 'Overview';
        }
      }

      let pending = false;

      window.addEventListener(
        'scroll',
        () => {
          if (pending) {
            return;
          }

          pending = true;
          requestAnimationFrame(() => {
            updateOutline();
            pending = false;
          });
        },
        { passive: true },
      );
      updateOutline();
      root.dataset.docsReady = '';
    },
    { once: true },
  );
})();
