/**
 * FUNDAÇÃO SCP — SISTEMA DE CAMPO
 * pdf-export.js — Renderização da Ficha de Pessoal em Página Única, Pop-ups de Arma/Nota, Acordeões e PDF Editável
 */

import {
  SKILLS_DEFINITION,
  calculateMaxPV,
  calculateMaxSAN,
  calculateSkillTotal,
  calculateDefenses,
  getSanityRollInfo,
  calculateWeaponDamageFormula
} from './calculations.js';

import {
  getCharacterById,
  saveCharacter,
  getAllItems,
  saveItem,
  saveImage,
  getImage
} from './storage.js';

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(title, message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `scp-toast ${type}`;
  toast.innerHTML = `<div><strong class="scp-toast-title">${escapeHTML(title)}</strong><span>${escapeHTML(message)}</span></div>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

let currentCharacter = null;
let resolvedItems = [];
let libraryItemsCache = [];
let notesList = [];
let portraitDataUrl = null;
let manualPdfBytes = null;
let activeRightTab = 'combate';
let modalWeaponImageDataUrl = null;

function normalizeNotes(char) {
  if (Array.isArray(char.notesList)) {
    return char.notesList.map((n, idx) => ({
      id: n.id || `note_${idx}_${Date.now()}`,
      title: String(n.title || `Nota ${idx + 1}`),
      content: String(n.content || '')
    }));
  }
  if (typeof char.notes === 'string' && char.notes.trim()) {
    return [{
      id: `note_legacy_${Date.now()}`,
      title: 'Anotações Operacionais',
      content: char.notes.trim()
    }];
  }
  return [];
}

function syncNotesBackToCharacter() {
  if (!currentCharacter) return;
  currentCharacter.notesList = notesList;
  currentCharacter.notes = notesList
    .map((n) => (n.title ? `${n.title}: ${n.content}` : n.content))
    .join('\n\n');
}

async function refreshLibraryItemsCache() {
  const allItems = await getAllItems();
  libraryItemsCache = await Promise.all(
    allItems.map(async (item) => ({
      ...item,
      imageUrl: item.imageId ? await getImage(item.imageId) : null
    }))
  );
  return libraryItemsCache;
}

async function loadCharacterSheet() {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');

  if (!id) {
    showSheetError('Nenhum identificador de personagem informado na URL.');
    return;
  }

  const char = await getCharacterById(id);
  if (!char) {
    showSheetError('Registro de personagem não encontrado no armazenamento local.');
    return;
  }

  currentCharacter = {
    ...char,
    attributes: {
      MEN: Number(char.attributes?.MEN) || 0,
      FOR: Number(char.attributes?.FOR) || 0,
      ENE: Number(char.attributes?.ENE) || 0
    },
    skills: { ...(char.skills || {}) },
    inventory: Array.isArray(char.inventory) ? [...char.inventory] : []
  };

  notesList = normalizeNotes(currentCharacter);

  const allItems = await refreshLibraryItemsCache();
  const itemMap = new Map(allItems.map((i) => [i.id, i]));

  resolvedItems = [];
  for (const entry of currentCharacter.inventory) {
    const item = itemMap.get(entry.itemId);
    if (item) {
      resolvedItems.push({
        ...item,
        trained: Boolean(entry.trained),
        imageUrl: item.imageUrl || null
      });
    }
  }

  portraitDataUrl = currentCharacter.portraitId ? await getImage(currentCharacter.portraitId) : null;

  renderHtmlSheet();
}

function showSheetError(msg) {
  const errEl = document.getElementById('sheet-error');
  errEl.textContent = msg;
  errEl.style.display = 'block';
  document.getElementById('sheets-container').style.display = 'none';
}

function updateBarsUi() {
  const c = currentCharacter;
  if (!c) return;
  const maxPV = calculateMaxPV(c.attributes.FOR);
  const maxSAN = calculateMaxSAN(c.category, c.attributes.FOR, c.attributes.MEN);

  c.pvCurrent = Math.max(0, Number(c.pvCurrent) || 0);
  c.sanCurrent = Math.max(0, Number(c.sanCurrent) || 0);

  document.getElementById('sf-pv-display').textContent = `${c.pvCurrent} / ${maxPV}`;
  document.getElementById('sf-san-display').textContent = `${c.sanCurrent} / ${maxSAN}`;

  const pvPct = maxPV > 0 ? Math.min(100, Math.max(0, (c.pvCurrent / maxPV) * 100)) : 0;
  const sanPct = maxSAN > 0 ? Math.min(100, Math.max(0, (c.sanCurrent / maxSAN) * 100)) : 0;

  document.getElementById('sf-pv-bar').style.width = `${pvPct}%`;
  document.getElementById('sf-san-bar').style.width = `${sanPct}%`;
}

function recalculateAllStatsFromAttributes() {
  if (!currentCharacter) return;
  const c = currentCharacter;

  document.getElementById('sf-men').textContent = c.attributes.MEN;
  document.getElementById('sf-for').textContent = c.attributes.FOR;
  document.getElementById('sf-ene').textContent = c.attributes.ENE;

  updateBarsUi();

  const defs = calculateDefenses(c.attributes);
  document.getElementById('sf-def').textContent = defs.defense;
  document.getElementById('sf-des').textContent = defs.dodge;

  SKILLS_DEFINITION.forEach((sk) => {
    const bonus = Number(c.skills?.[sk.id]) || 0;
    const total = calculateSkillTotal(sk, c.attributes, bonus);
    const totalEl = document.getElementById(`live-sk-total-${sk.id}`);
    if (totalEl) totalEl.textContent = `+${total}`;
  });

  renderRightPanelTab(activeRightTab);
}

function renderModeTabsHtml(tabName, titleText) {
  const isCombate = tabName === 'combate';
  const isInv = tabName === 'inventario';
  const isNotes = tabName === 'anotacoes';
  return `
    <div class="sheet-section-bar">${titleText}</div>
    <div class="right-mode-bar no-print" role="tablist" aria-label="Modos da ficha">
      <button type="button" class="right-mode-tab ${isCombate ? 'active' : ''}" data-tab="combate">COMBATE</button>
      <button type="button" class="right-mode-tab ${isInv ? 'active' : ''}" data-tab="inventario">INVENTÁRIO</button>
      <button type="button" class="right-mode-tab ${isNotes ? 'active' : ''}" data-tab="anotacoes">ANOTAÇÕES</button>
    </div>
  `;
}

function renderRightPanelTab(tabName = activeRightTab) {
  activeRightTab = tabName;
  const rightPanel = document.getElementById('sheet-right-panel');
  const c = currentCharacter;
  if (!rightPanel || !c) return;

  if (tabName === 'inventario') {
    const accordions = resolvedItems.length
      ? resolvedItems
          .map((it, idx) => {
            const detailsParts = [
              `Tipo: ${it.type || 'Equipamento'}`,
              `Dano: ${it.damage || '-'}`,
              `Alcance: ${it.range || '-'}`
            ];
            if (it.proficiency) detailsParts.push(`Proficiência: ${it.proficiency}`);
            if (it.grip) detailsParts.push(`Empunhadura: ${it.grip}`);
            if (it.crit) detailsParts.push(`Crítico: ${it.crit} (x${it.multiplier || 2})`);
            if (it.damageType) detailsParts.push(`Tipo de Dano: ${it.damageType}`);
            if (it.category !== undefined && it.category !== '') detailsParts.push(`Categoria: ${it.category}`);
            if (it.slots !== undefined && it.slots !== '') detailsParts.push(`Espaços: ${it.slots}`);

            const thumb = it.imageUrl
              ? `<div style="margin-bottom:8px;"><img src="${it.imageUrl}" class="sheet-mini-thumb" style="width:64px;height:64px;" data-zoom-src="${it.imageUrl}" data-zoom-caption="${escapeHTML(it.name)}" alt="${escapeHTML(it.name)}"></div>`
              : '';

            return `
              <div class="accordion-item" data-accordion>
                <button type="button" class="accordion-header">
                  <span class="accordion-title-wrap">
                    <span class="accordion-chevron">⌄</span>
                    <span>${escapeHTML(it.name)}</span>
                  </span>
                  <span class="badge">${escapeHTML(it.type || 'ITEM')}</span>
                </button>
                <div class="accordion-body">
                  ${thumb}
                  <div class="weapon-sheet-meta">${escapeHTML(detailsParts.join(' • '))}</div>
                  ${it.description ? `<p style="margin:8px 0 0; white-space:pre-wrap;">${escapeHTML(it.description)}</p>` : ''}
                  <div class="accordion-actions">
                    <button type="button" class="btn btn-sm" data-edit-weapon-idx="${idx}">Editar</button>
                    <button type="button" class="btn btn-sm btn-danger" data-remove-inv-idx="${idx}">Remover</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="weapon-sheet-meta">Nenhum item no inventário.</div>`;

    rightPanel.innerHTML = `
      ${renderModeTabsHtml('inventario', 'INVENTÁRIO')}
      <div class="panel-actions-bar no-print">
        <button type="button" class="btn btn-sm btn-primary" id="btn-open-add-weapon-inv">+ Adicionar Item / Arma</button>
      </div>
      <div class="accordion-list">${accordions}</div>
    `;
    return;
  }

  if (tabName === 'anotacoes') {
    const noteAccordions = notesList.length
      ? notesList
          .map((n, idx) => `
            <div class="accordion-item" data-accordion>
              <button type="button" class="accordion-header">
                <span class="accordion-title-wrap">
                  <span class="accordion-chevron">⌄</span>
                  <span>${escapeHTML(n.title || `Nota ${idx + 1}`)}</span>
                </span>
              </button>
              <div class="accordion-body">
                <div style="white-space:pre-wrap;">${escapeHTML(n.content || '')}</div>
                <div class="accordion-actions">
                  <button type="button" class="btn btn-sm btn-danger" data-delete-note-idx="${idx}">Excluir</button>
                </div>
              </div>
            </div>
          `)
          .join('')
      : `<div class="weapon-sheet-meta">Nenhuma nota adicionada.</div>`;

    rightPanel.innerHTML = `
      ${renderModeTabsHtml('anotacoes', 'ANOTAÇÕES')}
      <div class="panel-actions-bar no-print">
        <button type="button" class="btn btn-sm btn-primary" id="btn-open-add-note">+ ADICIONAR NOTA</button>
      </div>
      <div class="accordion-list">${noteAccordions}</div>
    `;
    return;
  }

  const cards = [];
  for (let i = 0; i < resolvedItems.length; i++) {
    const w = resolvedItems[i];
    const dmgFormula = calculateWeaponDamageFormula(w, c.attributes.FOR, w.trained);
    const thumb = w.imageUrl
      ? `<img src="${w.imageUrl}" class="sheet-mini-thumb" data-zoom-src="${w.imageUrl}" data-zoom-caption="${escapeHTML(w.name)}" alt="">`
      : '';
    const extraMeta = [
      w.crit ? `Crítico ${w.crit} (x${w.multiplier || 2})` : '',
      w.damageType || '',
      w.grip || '',
      w.slots !== undefined && w.slots !== '' ? `${w.slots} esp.` : ''
    ].filter(Boolean).join(' • ');

    cards.push(`
      <div class="weapon-sheet-card">
        <div class="weapon-sheet-card-head">
          <div class="weapon-cell-flex">${thumb}<strong>${escapeHTML(w.name)}</strong></div>
          <span class="badge">${escapeHTML(w.type)}</span>
        </div>
        <div class="weapon-sheet-meta">Dano: <strong>${escapeHTML(dmgFormula)}</strong> • ${w.trained ? 'Treinado' : 'Destreinado'} • ${escapeHTML(w.range)}</div>
        ${extraMeta ? `<div class="weapon-sheet-meta" style="margin-top:3px;">${escapeHTML(extraMeta)}</div>` : ''}
        ${w.description ? `<div class="weapon-sheet-meta" style="margin-top:4px; white-space:pre-wrap;">${escapeHTML(w.description)}</div>` : ''}
        <div class="accordion-actions no-print">
          <button type="button" class="btn btn-sm" data-edit-weapon-idx="${i}">Editar</button>
          <button type="button" class="btn btn-sm btn-danger" data-remove-inv-idx="${i}">Remover</button>
        </div>
      </div>
    `);
  }

  rightPanel.innerHTML = `
    ${renderModeTabsHtml('combate', 'ARMAS &amp; ATAQUES')}
    <div class="panel-actions-bar no-print">
      <button type="button" class="btn btn-sm btn-primary" id="btn-open-add-weapon">+ Adicionar Arma</button>
    </div>
    <div class="weapons-cards-list">
      ${cards.length ? cards.join('') : '<div class="weapon-sheet-meta">Nenhuma arma equipada.</div>'}
    </div>
  `;
}

function renderHtmlSheet() {
  const c = currentCharacter;
  const isClassD = c.category === 'Classe-D';
  const levelStr = isClassD ? 'D' : String(c.level);

  document.title = `Ficha - ${c.name} | Fundação SCP`;
  document.getElementById('sheet-header-name').textContent = c.name;
  document.getElementById('sheet-header-meta').textContent =
    `${c.category} • ${isClassD ? 'Classe-D' : `Nível ${levelStr}`} • ${c.profession}`;

  document.getElementById('sf-jogador').value = c.player;
  document.getElementById('sf-nome').value = c.name;
  document.getElementById('sf-funcao').value = c.profession;
  document.getElementById('sf-nivel').textContent = levelStr;
  document.getElementById('sf-tipo').textContent = isClassD ? 'CLASSE-D' : 'FUNCIONÁRIO';

  document.getElementById('sf-men').textContent = c.attributes.MEN;
  document.getElementById('sf-for').textContent = c.attributes.FOR;
  document.getElementById('sf-ene').textContent = c.attributes.ENE;

  updateBarsUi();

  const defs = calculateDefenses(c.attributes);
  const sanInfo = getSanityRollInfo(c.category, c.level);
  document.getElementById('sf-def').textContent = defs.defense;
  document.getElementById('sf-des').textContent = defs.dodge;
  document.getElementById('sf-rolagem-san').textContent = sanInfo.formula;

  const skillsBody = document.getElementById('sf-skills-body');
  skillsBody.innerHTML = SKILLS_DEFINITION.map((sk) => {
    const bonus = Number(c.skills?.[sk.id]) || 0;
    const total = calculateSkillTotal(sk, c.attributes, bonus);
    return `
      <tr>
        <td class="col-sk-name">${sk.name}</td>
        <td><span class="badge">${sk.attr}</span></td>
        <td>
          <select class="skill-select-inline" data-live-skill="${sk.id}">
            <option value="0" ${bonus === 0 ? 'selected' : ''}>+0</option>
            <option value="2" ${bonus === 2 ? 'selected' : ''}>Treinado (+2)</option>
            <option value="4" ${bonus === 4 ? 'selected' : ''}>Veterano (+4)</option>
            <option value="6" ${bonus === 6 ? 'selected' : ''}>Expert (+6)</option>
          </select>
        </td>
        <td><strong id="live-sk-total-${sk.id}">+${total}</strong></td>
      </tr>
    `;
  }).join('');

  renderRightPanelTab(activeRightTab);

  const miniPortrait = document.getElementById('sf-portrait-mini');
  if (portraitDataUrl) {
    miniPortrait.innerHTML = `<img src="${portraitDataUrl}" data-zoom-src="${portraitDataUrl}" data-zoom-caption="${escapeHTML(c.name)}" alt="${escapeHTML(c.name)}">`;
  } else {
    miniPortrait.innerHTML = `<span>SEM FOTO</span>`;
  }
}

function renderWeaponModalImagePreview() {
  const box = document.getElementById('wm-img-preview');
  const rmBtn = document.getElementById('btn-wm-remove-img');
  if (!box) return;
  if (modalWeaponImageDataUrl) {
    box.innerHTML = `<img src="${modalWeaponImageDataUrl}" alt="Prévia da arma">`;
    if (rmBtn) rmBtn.style.display = 'inline-flex';
  } else {
    box.textContent = 'Sem imagem';
    if (rmBtn) rmBtn.style.display = 'none';
  }
}

function renderRegisteredArsenalInModal() {
  const listEl = document.getElementById('wm-arsenal-list');
  const countEl = document.getElementById('wm-arsenal-count');
  if (!listEl) return;

  if (countEl) {
    countEl.textContent = `${libraryItemsCache.length} ${libraryItemsCache.length === 1 ? 'ITEM' : 'ITENS'}`;
  }

  if (!libraryItemsCache.length) {
    listEl.innerHTML = `<div class="weapon-sheet-meta" style="grid-column: 1 / -1;">Nenhum equipamento registado no arsenal.</div>`;
    return;
  }

  listEl.innerHTML = libraryItemsCache
    .map((item) => {
      const thumbHtml = item.imageUrl
        ? `<img src="${item.imageUrl}" alt="${escapeHTML(item.name)}">`
        : `<span>SEM IMAGEM</span>`;

      return `
        <button type="button" class="weapon-arsenal-card" data-pick-arsenal-id="${escapeHTML(item.id)}" title="${escapeHTML(item.name)}">
          <div class="weapon-arsenal-thumb">${thumbHtml}</div>
          <span class="weapon-arsenal-name">${escapeHTML(item.name)}</span>
        </button>
      `;
    })
    .join('');
}

function fillWeaponModalFromLibraryItem(item) {
  if (!item) return;
  document.getElementById('wm-selected-lib-id').value = item.id || '';
  document.getElementById('wm-name').value = item.name || '';
  document.getElementById('wm-type').value = ['Arma branca', 'Arma de fogo', 'Outro'].includes(item.type)
    ? item.type
    : 'Arma branca';
  document.getElementById('wm-damage').value = item.damage || '';
  document.getElementById('wm-range').value = item.range || '';
  document.getElementById('wm-improvements').value = item.description || '';
  modalWeaponImageDataUrl = item.imageUrl || null;
  document.getElementById('wm-img-input').value = '';
  renderWeaponModalImagePreview();
}

async function openWeaponModal(editIdx = -1) {
  const modal = document.getElementById('weapon-modal');
  const titleEl = document.getElementById('weapon-modal-title');
  const confirmBtn = document.getElementById('btn-confirm-weapon-modal');
  document.getElementById('wm-edit-index').value = String(editIdx);
  document.getElementById('wm-selected-lib-id').value = '';

  await refreshLibraryItemsCache();
  renderRegisteredArsenalInModal();

  if (editIdx >= 0 && resolvedItems[editIdx]) {
    const w = resolvedItems[editIdx];
    titleEl.textContent = 'EDITAR EQUIPAMENTO';
    confirmBtn.textContent = 'SALVAR EQUIPAMENTO';
    document.getElementById('wm-name').value = w.name || '';
    document.getElementById('wm-type').value = ['Arma branca', 'Arma de fogo', 'Outro'].includes(w.type)
      ? w.type
      : 'Arma branca';
    document.getElementById('wm-damage').value = w.damage || '';
    document.getElementById('wm-range').value = w.range || '';
    document.getElementById('wm-improvements').value = w.description || '';
    modalWeaponImageDataUrl = w.imageUrl || null;
  } else {
    titleEl.textContent = 'CADASTRAR NOVO EQUIPAMENTO';
    confirmBtn.textContent = 'SALVAR EQUIPAMENTO';
    document.getElementById('wm-name').value = '';
    document.getElementById('wm-type').value = 'Arma branca';
    document.getElementById('wm-damage').value = '';
    document.getElementById('wm-range').value = '';
    document.getElementById('wm-improvements').value = '';
    modalWeaponImageDataUrl = null;
  }

  document.getElementById('wm-img-input').value = '';
  renderWeaponModalImagePreview();
  modal.classList.add('open');
}

function closeWeaponModal() {
  document.getElementById('weapon-modal').classList.remove('open');
}

async function saveWeaponFromModal() {
  if (!currentCharacter) return;

  const editIdx = Number(document.getElementById('wm-edit-index').value);
  const selectedLibId = document.getElementById('wm-selected-lib-id').value;
  const name = document.getElementById('wm-name').value.trim();
  const type = document.getElementById('wm-type').value;
  const damage = document.getElementById('wm-damage').value.trim();
  const range = document.getElementById('wm-range').value.trim();
  const description = document.getElementById('wm-improvements').value.trim();

  if (!name || !damage || !range) {
    showToast('Campos Obrigatórios', 'Preencha Nome do Item, Dano Base e Distância / Alcance.', 'warning');
    return;
  }

  const existing = editIdx >= 0 ? resolvedItems[editIdx] : null;
  const libMatch = selectedLibId ? libraryItemsCache.find((it) => it.id === selectedLibId) : null;
  let imageId = existing?.imageId || libMatch?.imageId || null;

  if (modalWeaponImageDataUrl) {
    imageId = await saveImage(modalWeaponImageDataUrl, imageId);
  } else if (imageId) {
    imageId = null;
  }

  const savedItem = await saveItem({
    id: existing?.id || libMatch?.id,
    name,
    type,
    damage,
    range,
    description,
    imageId,
    trained: Boolean(existing?.trained)
  });

  await refreshLibraryItemsCache();

  const resolvedObj = {
    ...savedItem,
    trained: Boolean(existing?.trained),
    imageUrl: modalWeaponImageDataUrl || null
  };

  if (editIdx >= 0 && resolvedItems[editIdx]) {
    resolvedItems[editIdx] = resolvedObj;
    if (currentCharacter.inventory[editIdx]) {
      currentCharacter.inventory[editIdx] = {
        itemId: savedItem.id,
        trained: Boolean(existing?.trained)
      };
    }
    showToast('Equipamento Atualizado', `"${savedItem.name}" atualizado.`, 'success');
  } else {
    resolvedItems.push(resolvedObj);
    currentCharacter.inventory.push({
      itemId: savedItem.id,
      trained: false
    });
    showToast('Equipamento Cadastrado', `"${savedItem.name}" adicionado à ficha.`, 'success');
  }

  await saveCharacter(currentCharacter);
  closeWeaponModal();
  renderRightPanelTab(activeRightTab);
}

async function removeInventoryItem(idx) {
  if (!currentCharacter || idx < 0 || idx >= resolvedItems.length) return;
  resolvedItems.splice(idx, 1);
  if (Array.isArray(currentCharacter.inventory)) {
    currentCharacter.inventory.splice(idx, 1);
  }
  await saveCharacter(currentCharacter);
  renderRightPanelTab(activeRightTab);
  showToast('Item Removido', 'Item removido da ficha.', 'warning');
}

function openNoteModal() {
  document.getElementById('nm-title').value = '';
  document.getElementById('nm-content').value = '';
  document.getElementById('note-modal').classList.add('open');
}

function closeNoteModal() {
  document.getElementById('note-modal').classList.remove('open');
}

async function saveNoteFromModal() {
  if (!currentCharacter) return;
  const title = document.getElementById('nm-title').value.trim();
  const content = document.getElementById('nm-content').value.trim();

  if (!title || !content) {
    showToast('Campos Obrigatórios', 'Preencha Título e Conteúdo da nota.', 'warning');
    return;
  }

  notesList.push({
    id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    content
  });

  syncNotesBackToCharacter();
  await saveCharacter(currentCharacter);
  closeNoteModal();
  renderRightPanelTab('anotacoes');
  showToast('Nota Adicionada', `"${title}" salva nas anotações.`, 'success');
}

async function deleteNoteAt(idx) {
  if (!currentCharacter || idx < 0 || idx >= notesList.length) return;
  notesList.splice(idx, 1);
  syncNotesBackToCharacter();
  await saveCharacter(currentCharacter);
  renderRightPanelTab('anotacoes');
  showToast('Nota Removida', 'Nota excluída.', 'warning');
}

async function saveLiveSheetChanges() {
  if (!currentCharacter) return;
  currentCharacter.name = document.getElementById('sf-nome').value.trim() || currentCharacter.name;
  currentCharacter.player = document.getElementById('sf-jogador').value.trim() || currentCharacter.player;
  currentCharacter.profession = document.getElementById('sf-funcao').value.trim() || currentCharacter.profession;
  syncNotesBackToCharacter();

  await saveCharacter(currentCharacter);
  document.getElementById('sheet-header-name').textContent = currentCharacter.name;
  showToast('Ficha Atualizada', 'Alterações salvas no armazenamento local.', 'success');
}

async function loadOriginalPdfBuffer() {
  if (manualPdfBytes) return manualPdfBytes;

  try {
    const response = await fetch('PDF/Ficha%20SCP%20edit%C3%A1vel.pdf');
    if (response.ok) {
      return await response.arrayBuffer();
    }
  } catch {
  }

  document.getElementById('pdf-fallback-box').style.display = 'flex';
  throw new Error('Selecione o arquivo "PDF/Ficha SCP editável.pdf" no seletor acima para gerar o PDF.');
}

async function getPdfLib() {
  if (window.PDFLib) return window.PDFLib;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Biblioteca pdf-lib indisponível offline. Utilize a opção Imprimir → Salvar como PDF.'));
    document.head.appendChild(script);
  });
  return window.PDFLib;
}

async function exportEditablePdf() {
  if (!currentCharacter) return;

  try {
    const pdfBytes = await loadOriginalPdfBuffer();
    const PDFLib = await getPdfLib();
    const pdfDoc = await PDFLib.PDFDocument.load(pdfBytes);
    const form = pdfDoc.getForm();
    const c = currentCharacter;
    const isClassD = c.category === 'Classe-D';

    const setText = (fieldName, value) => {
      try {
        form.getTextField(fieldName).setText(String(value ?? ''));
      } catch (e) {
        console.warn(`Campo não encontrado: ${fieldName}`, e);
      }
    };

    const setCheck = (fieldName, checked) => {
      try {
        const cb = form.getCheckBox(fieldName);
        if (checked) cb.check();
        else cb.uncheck();
      } catch (e) {
        console.warn(`Checkbox não encontrado: ${fieldName}`, e);
      }
    };

    setText('f_jogador', c.player);
    setText('f_nome', c.name);
    setText('f_funcao', c.profession);
    setText('f_nivel', isClassD ? 'D' : String(c.level));
    setText('f_tipo', c.category);

    setText('c_attr_men', c.attributes.MEN);
    setText('c_attr_for', c.attributes.FOR);
    setText('c_attr_ene', c.attributes.ENE);

    const maxPV = calculateMaxPV(c.attributes.FOR);
    const maxSAN = calculateMaxSAN(c.category, c.attributes.FOR, c.attributes.MEN);
    const defs = calculateDefenses(c.attributes);
    const sanInfo = getSanityRollInfo(c.category, c.level);

    setText('c_pv_max', maxPV);
    setText('c_pv_atual', c.pvCurrent);
    setText('c_san_max', maxSAN);
    setText('c_san_atual', c.sanCurrent);
    setText('c_def', defs.defense);
    setText('c_des', defs.dodge);
    setText('c_rolagem_san', sanInfo.formula);

    SKILLS_DEFINITION.forEach((sk) => {
      const idxStr = String(sk.index).padStart(2, '0');
      const bonus = Number(c.skills?.[sk.id]) || 0;
      const total = calculateSkillTotal(sk, c.attributes, bonus);

      setCheck(`sk${idxStr}_0`, bonus === 2);
      setCheck(`sk${idxStr}_1`, bonus === 4);
      setCheck(`sk${idxStr}_2`, bonus === 6);
      setText(`c_sk${idxStr}_total`, `+${total}`);
    });

    for (let i = 0; i < 6; i++) {
      const w = resolvedItems[i];
      if (w) {
        const dmgFormula = calculateWeaponDamageFormula(w, c.attributes.FOR, w.trained);
        const extra = [w.range, w.description].filter(Boolean).join(' — ');
        setText(`f_w${i}_arma`, w.name);
        setText(`f_w${i}_tipo`, w.type);
        setText(`f_w${i}_dano`, dmgFormula);
        setCheck(`w${i}_trein`, w.trained);
        setText(`f_w${i}_esp`, extra);
      }
    }

    setText('f_nome2', c.name);
    setText('f_vantagens', c.advantages || '');
    setText('f_notas', c.notes || '');

    for (let i = 0; i < 14; i++) {
      const idxStr = String(i).padStart(2, '0');
      const item = resolvedItems[i];
      if (item) {
        const det = `${item.type} | Dano: ${item.damage} | Alcance: ${item.range}${item.description ? ' — ' + item.description : ''}`;
        setText(`f_inv${idxStr}_item`, item.name);
        setText(`f_inv${idxStr}_det`, det);
      }
    }

    if (portraitDataUrl) {
      const pages = pdfDoc.getPages();
      if (pages[1]) {
        const isPng = portraitDataUrl.startsWith('data:image/png');
        const embeddedImg = isPng
          ? await pdfDoc.embedPng(portraitDataUrl)
          : await pdfDoc.embedJpg(portraitDataUrl);

        const boxX = 362;
        const boxY = 582;
        const boxW = 187;
        const boxH = 178;

        const scale = Math.min(boxW / embeddedImg.width, boxH / embeddedImg.height);
        const drawW = embeddedImg.width * scale;
        const drawH = embeddedImg.height * scale;
        const offsetX = boxX + (boxW - drawW) / 2;
        const offsetY = boxY + (boxH - drawH) / 2;

        pages[1].drawImage(embeddedImg, {
          x: offsetX,
          y: offsetY,
          width: drawW,
          height: drawH
        });
      }
    }

    const savedBytes = await pdfDoc.save();
    const blob = new Blob([savedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);

    const safeName = c.name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'Personagem';
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ficha - ${safeName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    showToast('PDF Exportado', `Arquivo "Ficha - ${safeName}.pdf" gerado com campos editáveis preservados.`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Aviso na Exportação PDF', err.message || 'Falha ao exportar PDF.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  await loadCharacterSheet();

  document.getElementById('btn-save-live-sheet').addEventListener('click', saveLiveSheetChanges);

  document.querySelectorAll('[data-attr-adjust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!currentCharacter) return;
      const attr = btn.dataset.attrAdjust;
      const delta = Number(btn.dataset.delta) || 0;
      currentCharacter.attributes[attr] = Math.max(0, (Number(currentCharacter.attributes[attr]) || 0) + delta);
      recalculateAllStatsFromAttributes();
    });
  });

  document.getElementById('btn-pv-dec-5').addEventListener('click', () => { currentCharacter.pvCurrent -= 5; updateBarsUi(); });
  document.getElementById('btn-pv-dec-1').addEventListener('click', () => { currentCharacter.pvCurrent -= 1; updateBarsUi(); });
  document.getElementById('btn-pv-inc-1').addEventListener('click', () => { currentCharacter.pvCurrent += 1; updateBarsUi(); });
  document.getElementById('btn-pv-inc-5').addEventListener('click', () => { currentCharacter.pvCurrent += 5; updateBarsUi(); });

  document.getElementById('btn-san-dec-5').addEventListener('click', () => { currentCharacter.sanCurrent -= 5; updateBarsUi(); });
  document.getElementById('btn-san-dec-1').addEventListener('click', () => { currentCharacter.sanCurrent -= 1; updateBarsUi(); });
  document.getElementById('btn-san-inc-1').addEventListener('click', () => { currentCharacter.sanCurrent += 1; updateBarsUi(); });
  document.getElementById('btn-san-inc-5').addEventListener('click', () => { currentCharacter.sanCurrent += 5; updateBarsUi(); });

  document.getElementById('sf-skills-body').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-live-skill]');
    if (!sel || !currentCharacter) return;
    const skId = sel.dataset.liveSkill;
    const bonus = Number(sel.value) || 0;
    currentCharacter.skills[skId] = bonus;
    const skDef = SKILLS_DEFINITION.find((s) => s.id === skId);
    if (skDef) {
      const total = calculateSkillTotal(skDef, currentCharacter.attributes, bonus);
      document.getElementById(`live-sk-total-${skId}`).textContent = `+${total}`;
    }
  });

  document.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-tab]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderRightPanelTab(btn.dataset.tab);
    });
  });

  const rightPanel = document.getElementById('sheet-right-panel');
  rightPanel.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      renderRightPanelTab(tabBtn.dataset.tab);
      return;
    }

    if (e.target.closest('#btn-open-add-weapon') || e.target.closest('#btn-open-add-weapon-inv')) {
      openWeaponModal(-1);
      return;
    }

    if (e.target.closest('#btn-open-add-note')) {
      openNoteModal();
      return;
    }

    const editWBtn = e.target.closest('[data-edit-weapon-idx]');
    if (editWBtn) {
      openWeaponModal(Number(editWBtn.dataset.editWeaponIdx));
      return;
    }

    const rmInvBtn = e.target.closest('[data-remove-inv-idx]');
    if (rmInvBtn) {
      removeInventoryItem(Number(rmInvBtn.dataset.removeInvIdx));
      return;
    }

    const delNoteBtn = e.target.closest('[data-delete-note-idx]');
    if (delNoteBtn) {
      deleteNoteAt(Number(delNoteBtn.dataset.deleteNoteIdx));
      return;
    }

    const accHeader = e.target.closest('.accordion-header');
    if (accHeader) {
      const item = accHeader.closest('[data-accordion]');
      if (item) item.classList.toggle('open');
    }
  });

  document.getElementById('btn-close-weapon-modal').addEventListener('click', closeWeaponModal);
  document.getElementById('btn-cancel-weapon-modal').addEventListener('click', closeWeaponModal);
  document.getElementById('btn-confirm-weapon-modal').addEventListener('click', saveWeaponFromModal);
  document.getElementById('weapon-modal').addEventListener('click', (e) => {
    if (e.target.id === 'weapon-modal') closeWeaponModal();
  });

  document.getElementById('wm-arsenal-list').addEventListener('click', (e) => {
    const card = e.target.closest('[data-pick-arsenal-id]');
    if (!card) return;
    const itemId = card.dataset.pickArsenalId;
    const found = libraryItemsCache.find((it) => it.id === itemId);
    if (found) {
      fillWeaponModalFromLibraryItem(found);
      showToast('Item Carregado', `"${found.name}" carregado no formulário.`, 'info');
    }
  });

  document.getElementById('btn-wm-select-img').addEventListener('click', () => {
    document.getElementById('wm-img-input').click();
  });
  document.getElementById('wm-img-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      modalWeaponImageDataUrl = String(reader.result || '');
      renderWeaponModalImagePreview();
    };
    reader.readAsDataURL(file);
  });
  document.getElementById('btn-wm-remove-img').addEventListener('click', () => {
    modalWeaponImageDataUrl = null;
    document.getElementById('wm-img-input').value = '';
    renderWeaponModalImagePreview();
  });

  document.getElementById('btn-close-note-modal').addEventListener('click', closeNoteModal);
  document.getElementById('btn-cancel-note-modal').addEventListener('click', closeNoteModal);
  document.getElementById('btn-confirm-note-modal').addEventListener('click', saveNoteFromModal);
  document.getElementById('note-modal').addEventListener('click', (e) => {
    if (e.target.id === 'note-modal') closeNoteModal();
  });

  document.getElementById('btn-edit-from-sheet').addEventListener('click', () => {
    if (currentCharacter) {
      window.location.href = `index.html?edit=${encodeURIComponent(currentCharacter.id)}`;
    }
  });

  document.getElementById('btn-print-sheet').addEventListener('click', () => {
    window.print();
  });

  document.getElementById('btn-export-pdf').addEventListener('click', exportEditablePdf);

  document.getElementById('manual-base-pdf').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      manualPdfBytes = await file.arrayBuffer();
      showToast('PDF Base Carregado', 'Clique novamente em "Exportar PDF Editável".', 'success');
    }
  });

  document.addEventListener('click', (e) => {
    const zoomEl = e.target.closest('[data-zoom-src]');
    if (zoomEl) {
      document.getElementById('lightbox-img').src = zoomEl.dataset.zoomSrc;
      document.getElementById('lightbox-caption').textContent = zoomEl.dataset.zoomCaption || '';
      document.getElementById('image-lightbox').classList.add('open');
    }
  });

  const closeLb = () => {
    document.getElementById('image-lightbox').classList.remove('open');
    document.getElementById('lightbox-img').src = '';
  };
  document.getElementById('btn-close-lightbox').addEventListener('click', closeLb);
  document.getElementById('image-lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'image-lightbox') closeLb();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeWeaponModal();
      closeNoteModal();
      closeLb();
    }
  });
});
