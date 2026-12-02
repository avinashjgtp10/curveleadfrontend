import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transformSync } from 'esbuild';
import * as React from 'react';
import { createElement } from 'react';
import { jsx as jsxRuntime, jsxs as jsxsRuntime } from 'react/jsx-runtime';
import { act, create } from 'react-test-renderer';

test('opening an open support ticket moves it to in progress and refreshes the counts', async () => {
  const tickets = [
    { id: 'ticket-1', name: 'Ticket one', status: 'open', priority: 'medium', message: 'First message' },
    { id: 'ticket-2', name: 'Ticket two', status: 'open', priority: 'high', message: 'Second message' },
  ];
  const updates = [];
  const api = {
    getSupportTickets: async ({ status } = {}) => ({
      data: { tickets: tickets.filter(ticket => !status || ticket.status === status).map(ticket => ({ ...ticket })) },
    }),
    updateSupportTicket: async (id, patch) => {
      updates.push([id, patch.status]);
      const ticket = tickets.find(item => item.id === id);
      ticket.status = patch.status;
      return { data: { ticket } };
    },
  };
  const module = { exports: {} };
  const code = transformSync(readFileSync(new URL('../src/superadmin/pages/SuperAdminSupportPage.jsx', import.meta.url), 'utf8'), {
    loader: 'jsx',
    format: 'cjs',
    jsx: 'automatic',
  }).code;
  const stub = () => null;
  const linkStatCard = ({ label, value, onClick }) => createElement('button', { onClick }, `${label}:${value}`);
  const events = [];
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    console,
    Date,
    Event,
    window: { dispatchEvent: event => events.push(event.type) },
    require(name) {
      if (name === 'react') return React;
      if (name === 'react/jsx-runtime') return { jsx: jsxRuntime, jsxs: jsxsRuntime };
      if (name.includes('services/api')) return { superAdminAPI: api };
      if (name.includes('LinkStatCard')) return linkStatCard;
      if (name === 'lucide-react') return new Proxy({}, { get: () => 'span' });
      return stub;
    },
  });

  let renderer;
  await act(async () => {
    renderer = create(createElement(module.exports.default));
    await new Promise(resolve => setImmediate(resolve));
  });

  const text = node => Array.isArray(node)
    ? node.map(text).join('')
    : node && typeof node === 'object'
      ? text(node.props?.children)
      : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
  const ticketButton = renderer.root.findAllByType('button')
    .find(button => text(button.props.children).includes('Ticket one'));
  assert.ok(ticketButton, 'ticket row is rendered');

  await act(async () => {
    ticketButton.props.onClick();
    await new Promise(resolve => setImmediate(resolve));
  });

  const buttonTexts = renderer.root.findAllByType('button').map(button => text(button.props.children));
  assert.ok(buttonTexts.includes('Open:1'));
  assert.ok(buttonTexts.includes('In Progress:1'));
  assert.deepEqual(updates, [['ticket-1', 'in_progress']]);
  assert.ok(events.includes('superadmin-support-tickets-updated'));
  await act(async () => renderer.unmount());
});
