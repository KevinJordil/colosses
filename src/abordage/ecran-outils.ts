import * as THREE from 'three';
import type { Monde } from './monde';

// Les petits outils de l'écran : écrire peu dans la page, poser un point du monde sur la vitre, et les dessins au trait.

const ecrits = new WeakMap<Element, Map<string, string>>();
/** N'écrit dans la page que ce qui change : c'est écrire qui coûte. */
export function regler(el: HTMLElement | SVGElement, nom: string, v: string) {
  let m = ecrits.get(el);
  if (!m) ecrits.set(el, (m = new Map()));
  if (m.get(nom) === v) return;
  m.set(nom, v);
  el.style.setProperty(nom, v);
}
export const placer = (el: HTMLElement | SVGElement, x: number, y: number, suite = '') => regler(el, 'transform', `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${suite}`);
export const allumer = (el: Element, nom: string, on: boolean) => { if (el.classList.contains(nom) !== on) el.classList.toggle(nom, on); };
export const cacher = (el: Element, on: boolean) => { if (el.hasAttribute('hidden') !== on) el.toggleAttribute('hidden', on); };

export function faire(classe: string, html = '', nom = 'div') {
  const el = document.createElement(nom);
  el.className = classe;
  el.innerHTML = html;
  return el;
}
export const borne = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export interface Point { x: number; y: number }
const p = new THREE.Vector3();
/** Un point du monde, en pixels sur la vitre, gardé à `bord` pixels du bord. */
export function projeter(monde: Monde, at: THREE.Vector3, haut: number, vue: { w: number; h: number }, bord: number, out: Point) {
  p.copy(at); p.y += haut; p.project(monde.camera);
  const dos = p.z > 1 ? -1 : 1;
  out.x = borne((p.x * dos * 0.5 + 0.5) * vue.w, bord, vue.w - bord);
  out.y = borne((0.5 - p.y * dos * 0.5) * vue.h, bord, vue.h - bord);
  return out;
}

const svg = (vue: string, dedans: string) => `<svg viewBox="${vue}" aria-hidden="true">${dedans}</svg>`;
/** Le grappin : le câble, l'œil, une tige et trois griffes qui remontent. */
const tige = 'M24 0V5M24 12V41', griffes = 'M24 42C15 42 7 36 4 22L12 27M24 42C33 42 41 36 44 22L36 27M24 42L19 34M24 42L29 34';
const croc = (nom: string) => `<g class="${nom}"><circle cx="24" cy="8.5" r="4"/><path d="${tige}${griffes}"/></g>`;
export const CROC = svg('0 0 48 48', `<g fill="none" stroke-linecap="round" stroke-linejoin="round">${croc('creux')}${croc('trait')}</g>`);
/** Une porte et sa herse, au trait. */
export const PORTE = svg('0 0 24 24', '<path fill="none" stroke="currentColor" stroke-width="1.6" d="M4 22V11a8 8 0 0 1 16 0v11zM9 4.5V22M15 4.5V22M4 11.5H20M4 17H20"/>');
export const DOIGT = svg('0 0 24 24', '<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M9 13.5V6a1.7 1.7 0 0 1 3.4 0v5.5l5 1.1c1.2.3 1.9 1.3 1.7 2.5l-.8 4.4c-.2 1-.9 1.5-1.8 1.5h-4.7c-.8 0-1.4-.3-1.9-.9L5.6 15.3c-.9-1.2.6-2.7 1.8-1.8zM6 6a5 5 0 0 1 9.5 0"/>');
