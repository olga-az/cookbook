(() => {
  'use strict';

  const PIN_KEY = 'cb_pin';
  const STORE_KEY = 'cb_recipes';
  const PAGE_SIZE = 20;
  const CATEGORIES = ['Завтрак', 'Суп', 'Основное блюдо', 'Салат', 'Выпечка', 'Десерт', 'Напиток', 'Заготовка'];

  const $ = (sel) => document.querySelector(sel);

  // --- Хранилище ---
  let recipes = load();
  let pinHash = localStorage.getItem(PIN_KEY) || null;

  // --- Импорт рецептов из recipes.json (один раз, при первом открытии) ---
(function importRecipesJson() {
  const KEY = 'cb_recipes';
  const IMPORTED = 'cb_imported_recipes';
  try {
    if (localStorage.getItem(IMPORTED)) return; // уже импортировали
    fetch('recipes.json')
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then((arr) => {
        if (!Array.isArray(arr) || !arr.length) return;
        const existing = JSON.parse(localStorage.getItem(KEY) || '[]');
        const seen = new Set(existing.map(x => x.id));
        const fresh = arr.filter(x => x.id && !seen.has(x.id));
        if (!fresh.length) { localStorage.setItem(IMPORTED, '1'); return; }
        const merged = [...fresh, ...existing];
        localStorage.setItem(KEY, JSON.stringify(merged));
        localStorage.setItem(IMPORTED, '1');
        console.log('Импортировано рецептов из recipes.json:', fresh.length);
      })
      .catch(() => {}); // файла нет / сеть недоступна — молча пропускаем
  } catch (e) {}
})();

function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function save() {
    // сортируем по дате убывания при каждом сохранении
    recipes.sort((a, b) => (b.added || 0) - (a.added || 0));
    localStorage.setItem(STORE_KEY, JSON.stringify(recipes));
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function now() {
    return Date.now();
  }

  // --- Пин-код (простой хэш, не криптография — защита от случайных правок) ---
  function hashPin(p) {
    let h = 0;
    for (let i = 0; i < p.length; i++) h = ((h << 5) - h + p.charCodeAt(i)) | 0;
    return String(h >>> 0);
  }

  async function askPin() {
    if (!pinHash) {
      const p = prompt('Задайте пин-код для защиты правок (4–6 цифр):');
      if (!p || p.length < 4) return false;
      pinHash = hashPin(p);
      localStorage.setItem(PIN_KEY, pinHash);
      return true;
    }
    const modal = $('#pin-modal');
    const input = $('#pin-input');
    input.value = '';
    modal.showModal();
    return new Promise((resolve) => {
      const form = modal.querySelector('form');
      const onsubmit = (e) => {
        e.preventDefault();
        const ok = hashPin(input.value) === pinHash;
        modal.close();
        form.removeEventListener('submit', onsubmit);
        resolve(ok);
      };
      form.addEventListener('submit', onsubmit);
      $('#btn-pin-cancel').onclick = () => {
        modal.close();
        form.removeEventListener('submit', onsubmit);
        resolve(false);
      };
    });
  }

  // --- Фото: в base64 (для GitHub Pages без бэкенда) ---
  function readPhoto(file) {
    if (!file) return Promise.resolve(null);
    return new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => res(null);
      r.readAsDataURL(file);
    });
  }

  // --- Рендер ---
  let currentPage = 1;
  let currentFilter = '';

  function filtered() {
    const q = currentFilter.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter((r) =>
      (r.title || '').toLowerCase().includes(q) ||
      (r.category || '').toLowerCase().includes(q) ||
      (r.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }

  function renderList() {
    const list = $('#recipe-list');
    const pag = $('#pagination');
    const items = filtered();
    const total = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    if (currentPage > total) currentPage = total;

    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = items.slice(start, start + PAGE_SIZE);

    if (!pageItems.length) {
      list.innerHTML = '<p class="empty">Рецептов пока нет. Добавьте первый!</p>';
    } else {
      list.innerHTML = pageItems.map((r) => `
        <article class="recipe-card" data-id="${r.id}">
          ${r.photo ? `<img src="${r.photo}" alt="${esc(r.title)}">` : ''}
          <div class="body">
            <h3>${esc(r.title)}</h3>
            <div class="meta">${esc(r.category)} · ${fmtDate(r.added)}</div>
            <div class="tags">${(r.tags || []).map(t => esc(t)).join(' · ')}</div>
            <div class="actions">
              <button class="btn" data-act="edit" data-id="${r.id}">Редактировать</button>
              <button class="btn btn-danger" data-act="del" data-id="${r.id}">Удалить</button>
            </div>
          </div>
        </article>
      `).join('');
    }

    // пагинация
    let pg = '';
    for (let i = 1; i <= total; i++) {
      pg += `<button class="btn ${i === currentPage ? 'btn-primary' : ''}" data-page="${i}">${i}</button>`;
    }
    pag.innerHTML = pg;
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtDate(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // --- Форма: заполнение select категорий ---
  function fillCategories(selected) {
    const sel = $('#f-category');
    sel.innerHTML = CATEGORIES.map((c) =>
      `<option value="${esc(c)}"${c === selected ? ' selected' : ''}>${esc(c)}</option>`
    ).join('');
  }

  // --- Открытие формы (создание / редактирование) ---
  let editId = null;

  function openForm(id) {
    editId = id;
    const modal = $('#recipe-modal');
    $('#modal-title').textContent = id ? 'Редактировать рецепт' : 'Новый рецепт';
    if (id) {
      const r = recipes.find((x) => x.id === id);
      if (!r) return;
      $('#f-title').value = r.title || '';
      $('#f-category').value = r.category || '';
      $('#f-tags').value = (r.tags || []).join(', ');
      $('#f-ingredients').value = (r.ingredients || []).join('\n');
      $('#f-steps').value = (r.steps || []).join('\n');
      $('#f-source').value = r.source || '';
      const prev = $('#f-photo-preview');
      if (r.photo) { prev.src = r.photo; prev.style.display = 'block'; } else prev.style.display = 'none';
    } else {
      $('#f-title').value = '';
      $('#f-tags').value = '';
      $('#f-ingredients').value = '';
      $('#f-steps').value = '';
      $('#f-source').value = '';
      $('#f-photo-preview').style.display = 'none';
      fillCategories('');
    }
    modal.showModal();
  }

  // --- Сохранение ---
  async function saveRecipe(e) {
    e.preventDefault();
    const title = $('#f-title').value.trim();
    if (!title) { alert('Укажите название'); return; }
    const category = $('#f-category').value;
    if (!category) { alert('Выберите категорию'); return; }

    const photoFile = $('#f-photo').files[0];
    let photo = null;
    if (photoFile) {
      photo = await readPhoto(photoFile);
    } else if (editId) {
      const old = recipes.find((r) => r.id === editId);
      photo = old ? old.photo : null;
    }

    const tags = $('#f-tags').value.split(',').map((t) => t.trim()).filter(Boolean);
    const ingredients = $('#f-ingredients').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const steps = $('#f-steps').value.split('\n').map((s) => s.trim()).filter(Boolean);
    const source = $('#f-source').value.trim();

    if (editId) {
      const idx = recipes.findIndex((r) => r.id === editId);
      if (idx >= 0) {
        recipes[idx] = { ...recipes[idx], title, photo, category, tags, ingredients, steps, source, updated: now() };
      }
    } else {
      recipes.push({ id: uid(), title, photo, category, tags, ingredients, steps, source, added: now(), updated: now() });
    }
    save();
    $('#recipe-modal').close();
    renderList();
  }

  // --- Удаление ---
  async function deleteRecipe(id) {
    const ok = await askPin();
    if (!ok) { alert('Неверный пин-код'); return; }
    recipes = recipes.filter((r) => r.id !== id);
    save();
    renderList();
  }

  // --- События ---
  $('#btn-add').onclick = () => {
    fillCategories('');
    openForm(null);
  };

  $('#btn-cancel').onclick = () => $('#recipe-modal').close();

  $('#recipe-modal').addEventListener('submit', saveRecipe);

  $('#f-photo').addEventListener('change', (e) => {
    const file = e.target.files[0];
    const prev = $('#f-photo-preview');
    if (file) {
      const url = URL.createObjectURL(file);
      prev.src = url;
      prev.style.display = 'block';
    } else {
      prev.style.display = 'none';
    }
  });

  $('#search-input').addEventListener('input', (e) => {
    currentFilter = e.target.value;
    currentPage = 1;
    renderList();
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (btn) {
      const id = btn.dataset.id;
      if (btn.dataset.act === 'edit') {
        const ok = await askPin();
        if (!ok) { alert('Неверный пин-код'); return; }
        fillCategories('');
        openForm(id);
      } else if (btn.dataset.act === 'del') {
        await deleteRecipe(id);
      }
    }
    const pg = e.target.closest('[data-page]');
    if (pg) {
      currentPage = Number(pg.dataset.page);
      renderList();
    }
  });

  // --- SW (кеш для офлайна) ---
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  // старт
  fillCategories('');
  renderList();
})();
