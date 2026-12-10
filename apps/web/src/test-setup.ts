import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';
import { installMatchMedia, resetMatchMedia } from './test-utils/match-media';

// jsdom has no showModal/close/showPopover/hidePopover; the stubs only toggle the `open` attribute (and fire
// `close` like the platform does), which is all the overlay specs observe.
const proto = HTMLDialogElement.prototype as Partial<HTMLDialogElement>;
if (typeof proto.showModal !== 'function') {
  proto.showModal = function showModal(this: HTMLDialogElement) {
    if (this.hasAttribute('open')) throw new DOMException('already open', 'InvalidStateError');
    this.setAttribute('open', '');
  };
}
if (typeof proto.close !== 'function') {
  proto.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
const htmlProto = HTMLElement.prototype as Partial<HTMLElement>;
if (typeof htmlProto.showPopover !== 'function') {
  htmlProto.showPopover = function showPopover(this: HTMLElement) {
    this.setAttribute('open', '');
  };
}
if (typeof htmlProto.hidePopover !== 'function') {
  htmlProto.hidePopover = function hidePopover(this: HTMLElement) {
    this.removeAttribute('open');
  };
}

beforeEach(() => {
  resetMatchMedia();
  installMatchMedia();
});

afterEach(() => {
  cleanup();
});
