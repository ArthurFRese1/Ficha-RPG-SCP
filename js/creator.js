/**
 * FUNDAÇÃO SCP — SISTEMA DE CAMPO
 * creator.js — Fluxo de criação/edição de personagens, etapas, perícias, inventário e arsenal
 */

import {
  SKILLS_DEFINITION,
  TRAINING_LEVELS,
  getTrainingRankName,
  getTrainingPointCost,
  calculateUsedSkillPoints,
  getInitialAttributePoints,
  getDefaultSkillLimit,
  calculateMaxPV,
  calculateMaxSAN,
  calculateSkillTotal,
  calculateDefenses,
  getSanityRollInfo
} from './calculations.js';

import {
  generateId,
  getPreferences,
  savePreferences,
  saveImage,
  getImage,
  deleteImage,
  getAllCharacters,
  getCharacterById,
  saveCharacter,
  deleteCharacter,
  getAllItems,
  getItemById,
  saveItem,
  deleteItemFromLibrary
} from './storage.js';

function escapeHTML(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createEmptyCharacter() {
  const prefs = getPreferences();
  const defaultSkills = {};
  SKILLS_DEFINITION.forEach((s) => {
    defaultSkills[s.id] = 0;
  });

  return {
    id: null,
    category: 'Funcionário da Fundação',
    level: '1',
    name: '',
    player: '',
    profession: '',
    attributes: { FOR: 0, MEN: 0, ENE: 0 },
    skills: defaultSkills,
    skillLimitOverride: prefs.defaultStaffSkillLimit || 4,
    pvCurrent: 10,
    sanCurrent: 0,
    inventory: [],
    advantages: '',
    notes: '',
    portraitId: null
  };
}

export class CharacterCreatorController {
  constructor({ notify, confirmDialog, openLightbox, switchView }) {
    this.notify = notify;
    this.confirmDialog = confirmDialog;
    this.openLightbox = openLightbox;
    this.switchView = switchView;

    this.currentStep = 1;
    this.draft = createEmptyCharacter();
    this.draftPortraitDataUrl = null;
    this.pendingItemImageDataUrl = null;
    this.removeCurrentItemImage = false;
  }

  async init() {
    this.bindLibraryEvents();
    this.bindCreatorEvents();
    this.bindEquipmentEvents();
    await this.renderCharacterLibrary();
    await this.renderEquipmentLibrary();
  }

  bindLibraryEvents() {
    document.getElementById('btn-new-character').addEventListener('click', () => {
      this.startNewCharacter();
    });

    document.getElementById('search-character').addEventListener('input', () => {
      this.renderCharacterLibrary();
    });

    document.getElementById('filter-category').addEventListener('change', () => {
      this.renderCharacterLibrary();
    });

    document.getElementById('filter-level').addEventListener('change', () => {
      this.renderCharacterLibrary();
    });

    document.getElementById('character-grid').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-char-action]');
      if (!btn) return;
      const action = btn.dataset.charAction;
      const id = btn.dataset.charId;

      if (action === 'view') {
        window.location.href = `ficha.html?id=${encodeURIComponent(id)}`;
      } else if (action === 'edit') {
        await this.editCharacter(id);
      } else if (action === 'duplicate') {
        await this.duplicateCharacter(id);
      } else if (action === 'delete') {
        await this.promptDeleteCharacter(id);
      }
    });
  }

  async renderCharacterLibrary() {
    const grid = document.getElementById('character-grid');
    const countBadge = document.getElementById('library-count');
    const searchTerm = document.getElementById('search-character').value.trim().toLowerCase();
    const catFilter = document.getElementById('filter-category').value;
    const lvlFilter = document.getElementById('filter-level').value;

    const allChars = await getAllCharacters();
    const filtered = allChars.filter((c) => {
      const matchesText =
        !searchTerm ||
        c.name.toLowerCase().includes(searchTerm) ||
        c.player.toLowerCase().includes(searchTerm) ||
        c.profession.toLowerCase().includes(searchTerm);
      const matchesCat = catFilter === 'all' || c.category === catFilter;
      const matchesLvl = lvlFilter === 'all' || String(c.level) === lvlFilter;
      return matchesText && matchesCat && matchesLvl;
    });

    countBadge.textContent = `${filtered.length} Registro${filtered.length === 1 ? '' : 's'}`;

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1;">
        Nenhum registro de pessoal encontrado com os critérios atuais. Clique em <strong>+ Novo Registro</strong> para iniciar.
      </div>`;
      return;
    }

    const cardsHtml = await Promise.all(
      filtered.map(async (c) => {
        const portraitUrl = c.portraitId ? await getImage(c.portraitId) : null;
        const maxPV = calculateMaxPV(c.attributes.FOR);
        const maxSAN = calculateMaxSAN(c.category, c.attributes.FOR, c.attributes.MEN);
        const isClassD = c.category === 'Classe-D';
        const levelLabel = isClassD ? 'CLASSE-D' : `NÍVEL ${escapeHTML(c.level)}`;
        const badgeClass = isClassD ? 'badge-class-d' : 'badge-staff';
        const updated = new Date(c.updatedAt).toLocaleString('pt-BR', {
          dateStyle: 'short',
          timeStyle: 'short'
        });

        const avatarHtml = portraitUrl
          ? `<img src="${portraitUrl}" alt="Retrato de ${escapeHTML(c.name)}" class="char-avatar">`
          : `<div class="char-avatar">SEM<br>FOTO</div>`;

        return `
          <div class="char-card">
            <div class="char-card-top">
              ${avatarHtml}
              <div class="char-info">
                <h3 title="${escapeHTML(c.name)}">${escapeHTML(c.name)}</h3>
                <div class="char-meta-line">Função: <strong>${escapeHTML(c.profession)}</strong></div>
                <div class="char-meta-line">Jogador(a): ${escapeHTML(c.player)}</div>
                <div class="char-badges">
                  <span class="badge ${badgeClass}">${levelLabel}</span>
                  <span class="badge">${escapeHTML(c.category)}</span>
                </div>
              </div>
            </div>
            <div class="char-card-stats">
              <span>FOR ${c.attributes.FOR} • MEN ${c.attributes.MEN} • ENE ${c.attributes.ENE}</span>
              <span>PV ${c.pvCurrent}/${maxPV} • SAN ${c.sanCurrent}/${maxSAN}</span>
            </div>
            <div class="char-card-stats" style="font-size:10px; color:var(--text-muted);">
              <span>Atualizado em: ${updated}</span>
            </div>
            <div class="char-card-actions">
              <button type="button" class="btn btn-sm btn-primary" data-char-action="view" data-char-id="${c.id}">Visualizar Ficha</button>
              <button type="button" class="btn btn-sm" data-char-action="edit" data-char-id="${c.id}">Editar</button>
              <button type="button" class="btn btn-sm" data-char-action="duplicate" data-char-id="${c.id}">Duplicar</button>
              <button type="button" class="btn btn-sm btn-danger" data-char-action="delete" data-char-id="${c.id}">Excluir</button>
            </div>
          </div>
        `;
      })
    );

    grid.innerHTML = cardsHtml.join('');
  }

  startNewCharacter() {
    this.draft = createEmptyCharacter();
    this.draftPortraitDataUrl = null;
    this.currentStep = 1;
    document.getElementById('creator-mode-title').textContent = 'Novo Registro de Pessoal';
    this.syncFormFromDraft();
    this.goToStep(1);
    this.switchView('creator');
  }

  async editCharacter(id) {
    const char = await getCharacterById(id);
    if (!char) {
      this.notify('Erro', 'Registro de personagem não encontrado.', 'error');
      return;
    }
    this.draft = JSON.parse(JSON.stringify(char));
    this.draftPortraitDataUrl = char.portraitId ? await getImage(char.portraitId) : null;
    this.currentStep = 1;
    document.getElementById('creator-mode-title').textContent = `Editando Registro: ${char.name}`;
    this.syncFormFromDraft();
    this.goToStep(1);
    this.switchView('creator');
  }

  async duplicateCharacter(id) {
    const original = await getCharacterById(id);
    if (!original) return;

    let newPortraitId = null;
    if (original.portraitId) {
      const imgData = await getImage(original.portraitId);
      if (imgData) {
        newPortraitId = await saveImage(imgData);
      }
    }

    const copy = {
      ...JSON.parse(JSON.stringify(original)),
      id: generateId('char'),
      name: `${original.name} (Cópia)`,
      portraitId: newPortraitId
    };

    await saveCharacter(copy);
    await this.renderCharacterLibrary();
    this.notify('Registro Duplicado', `Cópia independente de "${original.name}" criada com sucesso.`, 'success');
  }

  async promptDeleteCharacter(id) {
    const char = await getCharacterById(id);
    if (!char) return;
    this.confirmDialog(
      'Excluir Registro de Pessoal',
      `Deseja realmente excluir permanentemente o registro de "${char.name}"? Esta ação não pode ser desfeita.`,
      async () => {
        await deleteCharacter(id);
        await this.renderCharacterLibrary();
        this.notify('Registro Removido', `O personagem "${char.name}" foi excluído do arquivo.`, 'warning');
      }
    );
  }

  bindCreatorEvents() {
    document.getElementById('btn-cancel-creator').addEventListener('click', () => {
      this.switchView('library');
    });

    document.getElementById('creator-stepper').addEventListener('click', (e) => {
      const btn = e.target.closest('.step-item');
      if (!btn) return;
      const targetStep = Number(btn.dataset.step);
      if (targetStep <= this.currentStep || this.validateUpToStep(targetStep - 1)) {
        this.goToStep(targetStep);
      }
    });

    document.getElementById('btn-prev-step').addEventListener('click', () => {
      if (this.currentStep > 1) {
        this.goToStep(this.currentStep - 1);
      }
    });

    document.getElementById('btn-next-step').addEventListener('click', () => {
      if (this.validateStep(this.currentStep)) {
        this.goToStep(this.currentStep + 1);
      }
    });

    document.getElementById('btn-save-character').addEventListener('click', () => {
      this.handleSaveCharacter();
    });

    const catSelect = document.getElementById('char-category');
    const lvlSelect = document.getElementById('char-level');

    catSelect.addEventListener('change', () => {
      this.draft.category = catSelect.value;
      this.updateLevelSelectorState();
      this.draft.skillLimitOverride = getDefaultSkillLimit(this.draft.category);
      document.getElementById('custom-skill-limit').value = this.draft.skillLimitOverride;
      this.recalculateVitalsAndSync();
    });

    lvlSelect.addEventListener('change', () => {
      this.draft.level = lvlSelect.value;
      this.recalculateVitalsAndSync();
    });

    document.getElementById('char-name').addEventListener('input', (e) => {
      this.draft.name = e.target.value;
    });
    document.getElementById('char-player').addEventListener('input', (e) => {
      this.draft.player = e.target.value;
    });
    document.getElementById('char-profession').addEventListener('input', (e) => {
      this.draft.profession = e.target.value;
    });

    document.querySelectorAll('[data-attr-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const attr = btn.dataset.attr;
        const action = btn.dataset.attrAction;
        this.adjustAttribute(attr, action === 'inc' ? 1 : -1);
      });
    });

    document.getElementById('custom-skill-limit').addEventListener('input', (e) => {
      const val = Math.max(0, Math.min(60, Number(e.target.value) || 0));
      this.draft.skillLimitOverride = val;
      if (this.draft.category !== 'Classe-D') {
        savePreferences({ defaultStaffSkillLimit: val });
      }
      this.renderSkillsTable();
    });

    document.getElementById('skills-table-body').addEventListener('change', (e) => {
      const sel = e.target.closest('select[data-skill-id]');
      if (!sel) return;
      this.draft.skills[sel.dataset.skillId] = Number(sel.value) || 0;
      this.renderSkillsTable();
    });

    document.getElementById('char-pv-current').addEventListener('input', (e) => {
      const val = Math.max(0, Number(e.target.value) || 0);
      this.draft.pvCurrent = val;
    });

    document.getElementById('char-san-current').addEventListener('input', (e) => {
      const val = Math.max(0, Number(e.target.value) || 0);
      this.draft.sanCurrent = val;
    });

    document.getElementById('creator-item-search').addEventListener('input', () => {
      this.renderCreatorInventoryStep();
    });

    document.getElementById('btn-quick-new-item').addEventListener('click', () => {
      this.openItemModal(null);
    });

    document.getElementById('creator-library-items').addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-add-inv-id]');
      if (addBtn) {
        this.addItemToDraftInventory(addBtn.dataset.addInvId);
        return;
      }
      const thumb = e.target.closest('[data-zoom-src]');
      if (thumb) {
        this.openLightbox(thumb.dataset.zoomSrc, thumb.dataset.zoomCaption);
      }
    });

    document.getElementById('char-inventory-list').addEventListener('click', (e) => {
      const remBtn = e.target.closest('[data-rem-inv-idx]');
      if (remBtn) {
        const idx = Number(remBtn.dataset.remInvIdx);
        this.draft.inventory.splice(idx, 1);
        this.renderCreatorInventoryStep();
        return;
      }
      const thumb = e.target.closest('[data-zoom-src]');
      if (thumb) {
        this.openLightbox(thumb.dataset.zoomSrc, thumb.dataset.zoomCaption);
      }
    });

    document.getElementById('char-inventory-list').addEventListener('change', (e) => {
      const chk = e.target.closest('input[data-train-inv-idx]');
      if (chk) {
        const idx = Number(chk.dataset.trainInvIdx);
        if (this.draft.inventory[idx]) {
          this.draft.inventory[idx].trained = chk.checked;
        }
      }
    });

    document.getElementById('char-advantages').addEventListener('input', (e) => {
      this.draft.advantages = e.target.value;
    });

    document.getElementById('char-notes').addEventListener('input', (e) => {
      this.draft.notes = e.target.value;
    });

    const portraitInput = document.getElementById('char-portrait-input');
    document.getElementById('btn-select-portrait').addEventListener('click', () => {
      portraitInput.click();
    });

    portraitInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        this.notify('Arquivo Inválido', 'Selecione uma imagem válida (PNG, JPG ou WEBP).', 'error');
        return;
      }
      this.draftPortraitDataUrl = await this.readFileAsDataUrl(file);
      this.renderPortraitPreview();
      portraitInput.value = '';
    });

    document.getElementById('btn-remove-portrait').addEventListener('click', () => {
      this.draftPortraitDataUrl = null;
      this.renderPortraitPreview();
    });

    document.getElementById('portrait-preview-container').addEventListener('click', (e) => {
      if (e.target.tagName === 'IMG' && this.draftPortraitDataUrl) {
        this.openLightbox(this.draftPortraitDataUrl, this.draft.name || 'Retrato do Personagem');
      }
    });
  }

  updateLevelSelectorState() {
    const lvlSelect = document.getElementById('char-level');
    const hint = document.getElementById('level-hint');

    if (this.draft.category === 'Classe-D') {
      lvlSelect.innerHTML = '<option value="D">Sem Nível Numérico (Classe-D)</option>';
      lvlSelect.value = 'D';
      lvlSelect.disabled = true;
      this.draft.level = 'D';
      hint.textContent = 'Indivíduos Classe-D não possuem credencial numérica.';
    } else {
      lvlSelect.disabled = false;
      lvlSelect.innerHTML = `
        <option value="1">Nível 1</option>
        <option value="2">Nível 2</option>
        <option value="3">Nível 3</option>
        <option value="4">Nível 4</option>
      `;
      if (!['1', '2', '3', '4'].includes(String(this.draft.level))) {
        this.draft.level = '1';
      }
      lvlSelect.value = String(this.draft.level);
      hint.textContent = 'Credencial operacional de 1 a 4.';
    }
  }

  syncFormFromDraft() {
    document.getElementById('char-category').value = this.draft.category;
    this.updateLevelSelectorState();
    document.getElementById('char-name').value = this.draft.name;
    document.getElementById('char-player').value = this.draft.player;
    document.getElementById('char-profession').value = this.draft.profession;

    document.getElementById('custom-skill-limit').value =
      this.draft.skillLimitOverride ?? getDefaultSkillLimit(this.draft.category);

    document.getElementById('char-advantages').value = this.draft.advantages || '';
    document.getElementById('char-notes').value = this.draft.notes || '';

    this.renderAttributesStep();
    this.renderSkillsTable();
    this.recalculateVitalsAndSync(true);
    this.renderPortraitPreview();
  }

  adjustAttribute(attr, delta) {
    const maxAllowed = getInitialAttributePoints(this.draft.category, this.draft.level);
    const used = this.draft.attributes.FOR + this.draft.attributes.MEN + this.draft.attributes.ENE;
    const currentVal = this.draft.attributes[attr];

    if (delta < 0 && currentVal <= 0) return;
    if (delta > 0 && used >= maxAllowed) {
      this.notify('Limite de Pontos', `Você já distribuiu todos os ${maxAllowed} pontos disponíveis.`, 'warning');
      return;
    }

    this.draft.attributes[attr] = currentVal + delta;
    this.renderAttributesStep();
    this.recalculateVitalsAndSync(true);
  }

  renderAttributesStep() {
    const totalPoints = getInitialAttributePoints(this.draft.category, this.draft.level);
    const { FOR, MEN, ENE } = this.draft.attributes;
    const used = FOR + MEN + ENE;
    const available = totalPoints - used;

    document.getElementById('val-FOR').textContent = FOR;
    document.getElementById('val-MEN').textContent = MEN;
    document.getElementById('val-ENE').textContent = ENE;
    document.getElementById('attr-points-total').textContent = totalPoints;
    document.getElementById('attr-points-used').textContent = used;
    document.getElementById('attr-points-available').textContent = available;

    const warn = document.getElementById('attr-limit-warning');
    warn.style.display = FOR > 5 || MEN > 5 || ENE > 5 ? 'block' : 'none';
  }

  renderSkillsTable() {
    const tbody = document.getElementById('skills-table-body');
    const limit = Number(document.getElementById('custom-skill-limit').value) || 0;
    document.getElementById('skills-limit-display').textContent = limit;

    const usedPoints = calculateUsedSkillPoints(this.draft.skills);

    const rows = SKILLS_DEFINITION.map((sk) => {
      const bonus = Number(this.draft.skills[sk.id]) || 0;
      const pointCost = getTrainingPointCost(bonus);
      const total = calculateSkillTotal(sk, this.draft.attributes, bonus);

      const options = TRAINING_LEVELS.map(
        (t) => `<option value="${t.value}" ${t.value === bonus ? 'selected' : ''}>${t.label}</option>`
      ).join('');

      const costLabel = pointCost === 0 ? '—' : `${pointCost} pt${pointCost > 1 ? 's' : ''}`;

      return `
        <tr>
          <td><strong>${sk.name}</strong></td>
          <td><span class="badge">${sk.attr}</span></td>
          <td>
            <select class="form-control input-compact" style="width:210px;" data-skill-id="${sk.id}">
              ${options}
            </select>
          </td>
          <td><span style="font-family:var(--font-mono); color:${pointCost > 0 ? 'var(--text-primary)' : 'var(--text-muted)'};">${costLabel}</span></td>
          <td>+${bonus}</td>
          <td><span class="skill-total-pill">+${total}</span></td>
        </tr>
      `;
    });

    tbody.innerHTML = rows.join('');
    document.getElementById('skills-trained-count').textContent = usedPoints;

    const warningEl = document.getElementById('skills-limit-warning');
    if (usedPoints > limit) {
      warningEl.style.display = 'block';
      warningEl.textContent =
        this.draft.category === 'Classe-D'
          ? `Aviso: Classe-D possui referência de 1 ponto de perícia ligado à ocupação civil anterior (${usedPoints} pontos gastos). Permitido apenas com autorização do Mestre.`
          : `Aviso: O gasto de pontos em perícias (${usedPoints} pts — Treinado: 1, Veterano: 2, Expert: 3) ultrapassou o limite de referência configurado (${limit} pts).`;
    } else {
      warningEl.style.display = 'none';
    }
  }

  recalculateVitalsAndSync(resetCurrentToMax = false) {
    const maxPV = calculateMaxPV(this.draft.attributes.FOR);
    const maxSAN = calculateMaxSAN(
      this.draft.category,
      this.draft.attributes.FOR,
      this.draft.attributes.MEN
    );

    if (resetCurrentToMax || this.draft.id === null) {
      this.draft.pvCurrent = maxPV;
      this.draft.sanCurrent = maxSAN;
    }

    document.getElementById('calc-pv-max').value = maxPV;
    document.getElementById('char-pv-current').value = this.draft.pvCurrent;
    document.getElementById('calc-san-max').value = maxSAN;
    document.getElementById('char-san-current').value = this.draft.sanCurrent;

    document.getElementById('san-formula-label').textContent =
      this.draft.category === 'Classe-D'
        ? 'Fórmula (Classe-D): piso(((FOR / 2) + MEN) / 2)'
        : 'Fórmula (Funcionário): teto(FOR / 2) + MEN';

    const defs = calculateDefenses(this.draft.attributes);
    document.getElementById('calc-defense').textContent = defs.defense;
    document.getElementById('calc-dodge').textContent = defs.dodge;

    const sanInfo = getSanityRollInfo(this.draft.category, this.draft.level);
    document.getElementById('calc-san-roll').textContent = sanInfo.formula;
    document.getElementById('calc-san-roll-desc').textContent = sanInfo.description;
  }

  addItemToDraftInventory(itemId) {
    this.draft.inventory.push({ itemId, trained: false });
    this.renderCreatorInventoryStep();
  }

  async renderCreatorInventoryStep() {
    const invListEl = document.getElementById('char-inventory-list');
    const libListEl = document.getElementById('creator-library-items');
    const search = document.getElementById('creator-item-search').value.trim().toLowerCase();

    const allItems = await getAllItems();
    const itemMap = new Map(allItems.map((i) => [i.id, i]));

    this.draft.inventory = this.draft.inventory.filter((entry) => itemMap.has(entry.itemId));
    document.getElementById('char-inv-count').textContent = `${this.draft.inventory.length} Itens`;

    if (this.draft.inventory.length === 0) {
      invListEl.innerHTML = `<div class="empty-state">Nenhum item adicionado ao inventário deste personagem.</div>`;
    } else {
      const invHtml = await Promise.all(
        this.draft.inventory.map(async (entry, idx) => {
          const item = itemMap.get(entry.itemId);
          const imgUrl = item.imageId ? await getImage(item.imageId) : null;
          const thumb = imgUrl
            ? `<img src="${imgUrl}" class="thumb-clickable" data-zoom-src="${imgUrl}" data-zoom-caption="${escapeHTML(item.name)}" alt="">`
            : '';
          return `
            <div class="item-row-card">
              <div class="item-row-main">
                ${thumb}
                <div class="item-row-info">
                  <strong>${escapeHTML(item.name)}</strong>
                  <span>${escapeHTML(item.type)} • Dano: ${escapeHTML(item.damage)} • ${escapeHTML(item.range)}</span>
                </div>
              </div>
              <label style="display:flex; align-items:center; gap:4px; font-size:11px; font-family:var(--font-mono);">
                <input type="checkbox" data-train-inv-idx="${idx}" ${entry.trained ? 'checked' : ''}> Treinado
              </label>
              <button type="button" class="btn btn-sm btn-danger" data-rem-inv-idx="${idx}">Remover</button>
            </div>
          `;
        })
      );
      invListEl.innerHTML = invHtml.join('');
    }

    const filteredLib = allItems.filter(
      (i) =>
        !search ||
        i.name.toLowerCase().includes(search) ||
        i.type.toLowerCase().includes(search) ||
        i.damage.toLowerCase().includes(search)
    );

    if (filteredLib.length === 0) {
      libListEl.innerHTML = `<div class="empty-state">Nenhum item cadastrado na biblioteca. Clique em "+ Cadastrar Item".</div>`;
    } else {
      const libHtml = await Promise.all(
        filteredLib.map(async (item) => {
          const imgUrl = item.imageId ? await getImage(item.imageId) : null;
          const thumb = imgUrl
            ? `<img src="${imgUrl}" class="thumb-clickable" data-zoom-src="${imgUrl}" data-zoom-caption="${escapeHTML(item.name)}" alt="">`
            : '';
          return `
            <div class="item-row-card">
              <div class="item-row-main">
                ${thumb}
                <div class="item-row-info">
                  <strong>${escapeHTML(item.name)}</strong>
                  <span>${escapeHTML(item.type)} • Dano: ${escapeHTML(item.damage)} • ${escapeHTML(item.range)}</span>
                </div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-add-inv-id="${item.id}">+ Adicionar</button>
            </div>
          `;
        })
      );
      libListEl.innerHTML = libHtml.join('');
    }
  }

  renderPortraitPreview() {
    const box = document.getElementById('portrait-preview-container');
    const remBtn = document.getElementById('btn-remove-portrait');

    if (this.draftPortraitDataUrl) {
      box.innerHTML = `<img src="${this.draftPortraitDataUrl}" alt="Pré-visualização do retrato">`;
      remBtn.style.display = 'inline-flex';
    } else {
      box.innerHTML = `<span class="portrait-placeholder">SEM IMAGEM</span>`;
      remBtn.style.display = 'none';
    }
  }

  async renderReviewStep() {
    const container = document.getElementById('review-container');
    const maxPV = calculateMaxPV(this.draft.attributes.FOR);
    const maxSAN = calculateMaxSAN(this.draft.category, this.draft.attributes.FOR, this.draft.attributes.MEN);
    const defs = calculateDefenses(this.draft.attributes);
    const sanRoll = getSanityRollInfo(this.draft.category, this.draft.level);
    const usedSkillPoints = calculateUsedSkillPoints(this.draft.skills);
    const skillLimit = this.draft.skillLimitOverride ?? getDefaultSkillLimit(this.draft.category);

    const trainedSkills = SKILLS_DEFINITION.filter((s) => (this.draft.skills[s.id] || 0) > 0).map(
      (s) => {
        const bonus = this.draft.skills[s.id];
        const rank = getTrainingRankName(bonus);
        const cost = getTrainingPointCost(bonus);
        const total = calculateSkillTotal(s, this.draft.attributes, bonus);
        return `${s.name} [${rank} • ${cost} pt${cost > 1 ? 's' : ''}] (+${total})`;
      }
    );

    const allItems = await getAllItems();
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const invNames = this.draft.inventory
      .map((entry) => {
        const it = itemMap.get(entry.itemId);
        return it ? `${it.name}${entry.trained ? ' [Treinado]' : ''}` : null;
      })
      .filter(Boolean);

    const portraitHtml = this.draftPortraitDataUrl
      ? `<img src="${this.draftPortraitDataUrl}" alt="Retrato" style="width:110px; height:130px; object-fit:cover; border:1px solid var(--border-strong);">`
      : `<span class="form-hint">Sem retrato anexado</span>`;

    container.innerHTML = `
      <div class="review-block">
        <h4>Identificação</h4>
        <p><strong>Nome:</strong> ${escapeHTML(this.draft.name)}</p>
        <p><strong>Jogador(a):</strong> ${escapeHTML(this.draft.player)}</p>
        <p><strong>Categoria:</strong> ${escapeHTML(this.draft.category)}</p>
        <p><strong>Nível de Acesso:</strong> ${this.draft.category === 'Classe-D' ? 'Classe-D' : `Nível ${escapeHTML(this.draft.level)}`}</p>
        <p><strong>Função/Profissão:</strong> ${escapeHTML(this.draft.profession)}</p>
      </div>

      <div class="review-block">
        <h4>Atributos, Saúde e Defesas</h4>
        <p><strong>FOR:</strong> ${this.draft.attributes.FOR} | <strong>MEN:</strong> ${this.draft.attributes.MEN} | <strong>ENE:</strong> ${this.draft.attributes.ENE}</p>
        <p><strong>PV:</strong> ${this.draft.pvCurrent} / ${maxPV}</p>
        <p><strong>SAN:</strong> ${this.draft.sanCurrent} / ${maxSAN}</p>
        <p><strong>Defesa:</strong> ${defs.defense} | <strong>Desvio:</strong> ${defs.dodge}</p>
        <p><strong>Teste de Sanidade:</strong> ${sanRoll.formula}</p>
      </div>

      <div class="review-block">
        <h4>Perícias (${usedSkillPoints} / ${skillLimit} pts utilizados)</h4>
        <p>${trainedSkills.length ? escapeHTML(trainedSkills.join(', ')) : 'Nenhuma perícia treinada.'}</p>
        <h4 style="margin-top:12px;">Inventário (${invNames.length})</h4>
        <p>${invNames.length ? escapeHTML(invNames.join(', ')) : 'Inventário vazio.'}</p>
      </div>

      <div class="review-block">
        <h4>Complementos &amp; Retrato</h4>
        <p><strong>Vantagens:</strong> ${this.draft.advantages ? escapeHTML(this.draft.advantages) : 'Nenhuma registrada.'}</p>
        <p><strong>Anotações:</strong> ${this.draft.notes ? escapeHTML(this.draft.notes) : 'Nenhuma registrada.'}</p>
        <div style="margin-top:8px;">${portraitHtml}</div>
      </div>
    `;
  }

  validateStep(step) {
    if (step === 1) {
      if (!this.draft.name.trim() || !this.draft.player.trim() || !this.draft.profession.trim()) {
        this.notify('Campos Obrigatórios', 'Preencha Nome do Personagem, Jogador(a) e Função/Profissão.', 'error');
        return false;
      }
      if (this.draft.category === 'Classe-D' && this.draft.level !== 'D') {
        this.notify('Combinação Inválida', 'Classe-D não pode possuir nível numérico.', 'error');
        return false;
      }
      if (this.draft.category === 'Funcionário da Fundação' && !['1', '2', '3', '4'].includes(String(this.draft.level))) {
        this.notify('Combinação Inválida', 'Selecione um Nível de Acesso entre 1 e 4.', 'error');
        return false;
      }
    }

    if (step === 2) {
      const total = getInitialAttributePoints(this.draft.category, this.draft.level);
      const { FOR, MEN, ENE } = this.draft.attributes;
      if (FOR < 0 || MEN < 0 || ENE < 0) {
        this.notify('Valores Inválidos', 'Os atributos não podem ser negativos.', 'error');
        return false;
      }
      const used = FOR + MEN + ENE;
      if (used !== total) {
        this.notify(
          'Distribuição Incompleta',
          `Distribua exatamente ${total} pontos antes de avançar (faltam ${total - used}).`,
          'error'
        );
        return false;
      }
    }

    if (step === 4) {
      if (this.draft.pvCurrent < 0 || this.draft.sanCurrent < 0) {
        this.notify('Valores Negativos', 'PV e SAN atuais não podem ser negativos.', 'error');
        return false;
      }
    }

    return true;
  }

  validateUpToStep(target) {
    for (let s = 1; s <= target; s++) {
      if (!this.validateStep(s)) return false;
    }
    return true;
  }

  async goToStep(step) {
    this.currentStep = step;

    document.querySelectorAll('.step-item').forEach((btn) => {
      const s = Number(btn.dataset.step);
      btn.classList.toggle('active', s === step);
      btn.classList.toggle('completed', s < step);
    });

    document.querySelectorAll('.creator-step').forEach((panel) => {
      panel.classList.toggle('active', Number(panel.dataset.stepPanel) === step);
    });

    document.getElementById('btn-prev-step').disabled = step === 1;
    document.getElementById('btn-next-step').style.display = step < 7 ? 'inline-flex' : 'none';
    document.getElementById('btn-save-character').style.display = step === 7 ? 'inline-flex' : 'none';

    if (step === 3) this.renderSkillsTable();
    if (step === 4) this.recalculateVitalsAndSync(false);
    if (step === 5) await this.renderCreatorInventoryStep();
    if (step === 7) await this.renderReviewStep();
  }

  async handleSaveCharacter() {
    if (!this.validateUpToStep(4)) return;

    try {
      if (this.draftPortraitDataUrl) {
        this.draft.portraitId = await saveImage(this.draftPortraitDataUrl, this.draft.portraitId);
      } else if (this.draft.portraitId) {
        const allChars = await getAllCharacters();
        const shared = allChars.some((c) => c.id !== this.draft.id && c.portraitId === this.draft.portraitId);
        if (!shared) {
          await deleteImage(this.draft.portraitId);
        }
        this.draft.portraitId = null;
      }

      const saved = await saveCharacter(this.draft);
      await this.renderCharacterLibrary();
      this.switchView('library');
      this.notify('Registro Salvo', `A ficha de "${saved.name}" foi armazenada com sucesso.`, 'success');
    } catch (err) {
      console.error(err);
      this.notify('Falha de Armazenamento', 'Não foi possível salvar o personagem no IndexedDB.', 'error');
    }
  }

  bindEquipmentEvents() {
    document.getElementById('btn-open-item-modal').addEventListener('click', () => {
      this.openItemModal(null);
    });

    document.getElementById('btn-export-arsenal').addEventListener('click', () => {
      this.handleExportArsenal();
    });

    const importInput = document.getElementById('import-arsenal-input');
    document.getElementById('btn-import-arsenal').addEventListener('click', () => {
      importInput.click();
    });

    importInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      await this.handleImportArsenal(file);
      importInput.value = '';
    });

    document.getElementById('search-library-item').addEventListener('input', () => {
      this.renderEquipmentLibrary();
    });

    document.getElementById('filter-item-type').addEventListener('change', () => {
      this.renderEquipmentLibrary();
    });

    const imgInput = document.getElementById('item-img-input');
    document.getElementById('btn-select-item-img').addEventListener('click', () => {
      imgInput.click();
    });

    imgInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        this.notify('Imagem Inválida', 'Selecione um arquivo de imagem válido.', 'error');
        return;
      }
      this.pendingItemImageDataUrl = await this.readFileAsDataUrl(file);
      this.removeCurrentItemImage = false;
      this.updateItemImageModalPreview(this.pendingItemImageDataUrl);
      imgInput.value = '';
    });

    document.getElementById('btn-remove-item-img').addEventListener('click', () => {
      this.pendingItemImageDataUrl = null;
      this.removeCurrentItemImage = true;
      this.updateItemImageModalPreview(null);
    });

    document.getElementById('btn-save-item').addEventListener('click', () => {
      this.handleSaveItem();
    });

    document.getElementById('equipment-library-grid').addEventListener('click', async (e) => {
      const thumb = e.target.closest('[data-zoom-src]');
      if (thumb) {
        this.openLightbox(thumb.dataset.zoomSrc, thumb.dataset.zoomCaption);
        return;
      }

      const btn = e.target.closest('[data-item-action]');
      if (!btn) return;
      const action = btn.dataset.itemAction;
      const id = btn.dataset.itemId;

      if (action === 'edit') {
        const item = await getItemById(id);
        if (item) this.openItemModal(item);
      } else if (action === 'delete') {
        const item = await getItemById(id);
        if (!item) return;
        this.confirmDialog(
          'Excluir Equipamento da Biblioteca',
          `Excluir "${item.name}" da biblioteca também removerá este item do inventário das fichas que o utilizam. Confirmar?`,
          async () => {
            await deleteItemFromLibrary(id);
            await this.renderEquipmentLibrary();
            await this.renderCreatorInventoryStep();
            this.notify('Item Excluído', `"${item.name}" foi removido da biblioteca.`, 'warning');
          }
        );
      }
    });
  }

  async handleExportArsenal() {
    try {
      const allItems = await getAllItems();
      if (allItems.length === 0) {
        this.notify('Arsenal Vazio', 'Não há equipamentos cadastrados para exportar.', 'warning');
        return;
      }

      const exportedItems = await Promise.all(
        allItems.map(async (item) => {
          const imageDataUrl = item.imageId ? await getImage(item.imageId) : null;
          return {
            name: item.name,
            type: item.type,
            damage: item.damage,
            range: item.range,
            description: item.description || '',
            imageDataUrl
          };
        })
      );

      const payload = {
        system: 'FUNDAÇÃO SCP — Sistema de Campo',
        exportType: 'arsenal',
        version: 1,
        exportedAt: new Date().toISOString(),
        items: exportedItems
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `SCP_Arsenal_${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      this.notify(
        'Arsenal Exportado',
        `${exportedItems.length} equipamento(s) exportado(s) com imagens para envio.`,
        'success'
      );
    } catch (err) {
      console.error(err);
      this.notify('Erro na Exportação', 'Não foi possível gerar o arquivo do arsenal.', 'error');
    }
  }

  async handleImportArsenal(file) {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const incomingItems = Array.isArray(parsed) ? parsed : parsed?.items;

      if (!Array.isArray(incomingItems) || incomingItems.length === 0) {
        this.notify('Arquivo Inválido', 'O arquivo selecionado não contém equipamentos válidos.', 'error');
        return;
      }

      const allowedTypes = ['Arma branca', 'Arma de fogo', 'Outro'];
      const existingItems = await getAllItems();
      const existingBySignature = new Map(
        existingItems.map((it) => [`${it.name.trim().toLowerCase()}|${it.type}`, it])
      );

      let importedCount = 0;
      let updatedCount = 0;

      for (const raw of incomingItems) {
        if (!raw || !raw.name || !raw.damage || !raw.range) continue;

        const name = String(raw.name).trim();
        const type = allowedTypes.includes(raw.type) ? raw.type : 'Outro';
        const damage = String(raw.damage).trim();
        const range = String(raw.range).trim();
        const description = String(raw.description || '').trim();

        const sig = `${name.toLowerCase()}|${type}`;
        const existing = existingBySignature.get(sig);

        let imageId = existing ? existing.imageId : null;
        if (typeof raw.imageDataUrl === 'string' && raw.imageDataUrl.startsWith('data:image/')) {
          imageId = await saveImage(raw.imageDataUrl, imageId);
        }

        await saveItem({
          id: existing ? existing.id : null,
          name,
          type,
          damage,
          range,
          description,
          imageId
        });

        if (existing) {
          updatedCount++;
        } else {
          importedCount++;
        }
      }

      await this.renderEquipmentLibrary();
      await this.renderCreatorInventoryStep();

      if (importedCount === 0 && updatedCount === 0) {
        this.notify('Nada Importado', 'Nenhum item válido foi encontrado no arquivo.', 'warning');
      } else {
        this.notify(
          'Arsenal Importado',
          `${importedCount} novo(s) item(ns) adicionado(s) e ${updatedCount} atualizado(s).`,
          'success'
        );
      }
    } catch (err) {
      console.error(err);
      this.notify('Falha na Importação', 'Verifique se o arquivo é um JSON exportado pelo sistema.', 'error');
    }
  }

  async openItemModal(item) {
    this.pendingItemImageDataUrl = null;
    this.removeCurrentItemImage = false;

    document.getElementById('item-modal-title').textContent = item
      ? `Editar Equipamento: ${item.name}`
      : 'Cadastrar Novo Equipamento';
    document.getElementById('item-edit-id').value = item ? item.id : '';
    document.getElementById('item-name').value = item ? item.name : '';
    document.getElementById('item-type').value = item ? item.type : 'Arma branca';
    document.getElementById('item-damage').value = item ? item.damage : '';
    document.getElementById('item-range').value = item ? item.range : '';
    document.getElementById('item-desc').value = item ? item.description || '' : '';

    const existingUrl = item?.imageId ? await getImage(item.imageId) : null;
    this.updateItemImageModalPreview(existingUrl);

    document.getElementById('item-modal').classList.add('open');
  }

  updateItemImageModalPreview(dataUrl) {
    const box = document.getElementById('item-img-preview');
    const remBtn = document.getElementById('btn-remove-item-img');
    if (dataUrl) {
      box.innerHTML = `<img src="${dataUrl}" alt="Prévia">`;
      remBtn.style.display = 'inline-flex';
    } else {
      box.textContent = 'Sem imagem';
      remBtn.style.display = 'none';
    }
  }

  async handleSaveItem() {
    const id = document.getElementById('item-edit-id').value || null;
    const name = document.getElementById('item-name').value.trim();
    const type = document.getElementById('item-type').value;
    const damage = document.getElementById('item-damage').value.trim();
    const range = document.getElementById('item-range').value.trim();
    const description = document.getElementById('item-desc').value.trim();

    if (!name || !damage || !range) {
      this.notify('Campos Obrigatórios', 'Preencha Nome, Dano Base e Distância do equipamento.', 'error');
      return;
    }

    const existing = id ? await getItemById(id) : null;
    let imageId = existing ? existing.imageId : null;

    if (this.pendingItemImageDataUrl) {
      imageId = await saveImage(this.pendingItemImageDataUrl, imageId);
    } else if (this.removeCurrentItemImage && imageId) {
      await deleteImage(imageId);
      imageId = null;
    }

    await saveItem({
      id,
      name,
      type,
      damage,
      range,
      description,
      imageId
    });

    document.getElementById('item-modal').classList.remove('open');
    await this.renderEquipmentLibrary();
    await this.renderCreatorInventoryStep();
    this.notify('Equipamento Salvo', `"${name}" foi salvo na biblioteca de arsenal.`, 'success');
  }

  async renderEquipmentLibrary() {
    const grid = document.getElementById('equipment-library-grid');
    const search = document.getElementById('search-library-item').value.trim().toLowerCase();
    const typeFilter = document.getElementById('filter-item-type').value;

    const items = await getAllItems();
    const filtered = items.filter((i) => {
      const matchText =
        !search ||
        i.name.toLowerCase().includes(search) ||
        i.damage.toLowerCase().includes(search) ||
        i.range.toLowerCase().includes(search) ||
        (i.description || '').toLowerCase().includes(search);
      const matchType = typeFilter === 'all' || i.type === typeFilter;
      return matchText && matchType;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
        Nenhum equipamento encontrado na biblioteca. Clique em <strong>+ Novo Equipamento</strong> para cadastrar.
      </div>`;
      return;
    }

    const html = await Promise.all(
      filtered.map(async (item) => {
        const imgUrl = item.imageId ? await getImage(item.imageId) : null;
        const thumb = imgUrl
          ? `<img src="${imgUrl}" class="thumb-clickable" data-zoom-src="${imgUrl}" data-zoom-caption="${escapeHTML(item.name)}" alt="${escapeHTML(item.name)}">`
          : `<div class="item-img-box">SEM<br>IMG</div>`;

        return `
          <div class="equip-card">
            <div class="equip-card-top">
              ${thumb}
              <div style="min-width:0; flex:1;">
                <strong style="display:block; font-size:15px;">${escapeHTML(item.name)}</strong>
                <span class="badge" style="margin:4px 0;">${escapeHTML(item.type)}</span>
                <div style="font-family:var(--font-mono); font-size:12px; color:var(--text-secondary);">
                  Dano: <strong>${escapeHTML(item.damage)}</strong> • Alcance: ${escapeHTML(item.range)}
                </div>
                ${item.description ? `<p style="font-size:12px; color:var(--text-muted); margin:6px 0 0;">${escapeHTML(item.description)}</p>` : ''}
              </div>
            </div>
            <div class="equip-card-actions">
              <button type="button" class="btn btn-sm" data-item-action="edit" data-item-id="${item.id}">Editar</button>
              <button type="button" class="btn btn-sm btn-danger" data-item-action="delete" data-item-id="${item.id}">Excluir</button>
            </div>
          </div>
        `;
      })
    );

    grid.innerHTML = html.join('');
  }

  readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
}