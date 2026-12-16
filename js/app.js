/**
 * FUNDAÇÃO SCP — SISTEMA DE CAMPO
 * app.js — Inicialização geral, navegação entre telas, modais, lightbox e notificações
 */

import { CharacterCreatorController } from './creator.js';

function showToast(title, message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `scp-toast ${type}`;

  const body = document.createElement('div');
  const titleEl = document.createElement('strong');
  titleEl.className = 'scp-toast-title';
  titleEl.textContent = title;

  const msgEl = document.createElement('span');
  msgEl.textContent = message;

  body.appendChild(titleEl);
  body.appendChild(msgEl);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-sm';
  closeBtn.textContent = '✕';
  closeBtn.onclick = () => toast.remove();

  toast.appendChild(body);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, 4500);
}

let confirmCallback = null;

function openConfirmDialog(title, message, onConfirm) {
  document.getElementById('confirm-modal-title').textContent = title;
  document.getElementById('confirm-modal-message').textContent = message;
  confirmCallback = onConfirm;
  document.getElementById('confirm-modal').classList.add('open');
}

function openLightbox(src, caption = '') {
  const lb = document.getElementById('image-lightbox');
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox-caption').textContent = caption;
  lb.classList.add('open');
}

function closeLightbox() {
  const lb = document.getElementById('image-lightbox');
  lb.classList.remove('open');
  document.getElementById('lightbox-img').src = '';
}

function switchView(viewName) {
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === viewName);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchView(btn.dataset.nav);
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal).classList.remove('open');
    });
  });

  document.getElementById('confirm-modal-ok').addEventListener('click', async () => {
    document.getElementById('confirm-modal').classList.remove('open');
    if (typeof confirmCallback === 'function') {
      const fn = confirmCallback;
      confirmCallback = null;
      await fn();
    }
  });

  document.getElementById('btn-close-lightbox').addEventListener('click', closeLightbox);
  document.getElementById('image-lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'image-lightbox') closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeLightbox();
  });

  const controller = new CharacterCreatorController({
    notify: showToast,
    confirmDialog: openConfirmDialog,
    openLightbox,
    switchView
  });

  await controller.init();

  const params = new URLSearchParams(window.location.search);
  const editId = params.get('edit');
  if (editId) {
    await controller.editCharacter(editId);
  }
});
