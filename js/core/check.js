import {
  WARD, COLS, COL_LABEL, LEAVE_LABEL, settingsOf, splitNames, leaveCovers, leaveBlocks, deadlineFor,
} from './common.js';
import { findIssues, weekendCounts, weekendOwed } from './penalty.js';
import { contextFor } from './generate.js';
import { vn } from './dates.js';

// Cảnh báo cho người xếp lịch. level: 'error' là phải sửa, 'warn' là nên xem.
export function check(state, m) {
  const ctx = contextFor(state, m.month);
  const settings = settingsOf(state);
  const out = [];
  const add = (level, code, message, slot, col = '', name = '') =>
    out.push({ level, code, message, slotId: slot?.id || '', col, name });
  const at = (s) => `${vn(s.date)}${s.shift === 'D' ? ' (ngày)' : s.shift === 'N' ? ' (đêm)' : ''}`;

  for (const s of m.slots) {
    for (const col of ['c1', 'c2', 'hm', 'tee']) {
      if (!s[col] && (col !== 'tee' || m.queues.tee?.length)) add('error', 'empty', `${at(s)}: chưa có người ở ${COL_LABEL[col]}`, s, col);
    }
    for (const col of COLS) {
      for (const name of splitNames(s[col])) {
        for (const l of m.inputs.leaves || []) {
          if (l.name !== name || !leaveCovers(l, s.date)) continue;
          if (leaveBlocks(l, m.month, settings)) {
            add('error', 'away', `${at(s)}: ${name} được xếp ${COL_LABEL[col]} nhưng đang ${LEAVE_LABEL[l.type] || 'bận'}`, s, col, name);
          } else {
            add('warn', 'selfSwap', `${at(s)}: ${name} có ${LEAVE_LABEL[l.type]} ${l.type === 'viecrieng' ? '(tự đổi trực)' : `nhưng nộp sau hạn ${vn(deadlineFor(m.month, settings.leaveDeadlineDay))}`}`, s, col, name);
          }
        }
      }
    }
    if (s.bv && m.queues.c1.includes(s.bv) && s.c1 !== s.bv) {
      add('warn', 'bv', `${at(s)}: ${s.bv} trực cọc 1 BV nhưng cọc 1 khoa là ${s.c1} (không bắt buộc trùng)`, s, 'c1', s.bv);
    }
  }

  const slotById = new Map(m.slots.map((s) => [s.id, s]));
  const TEXT = {
    sameDay: ['error', (n) => `${n} có hai vị trí trong cùng ngày`],
    gap: ['warn', (n) => `${n} trực cách buổi trước dưới ${settings.minGapDays} ngày`],
    consec: ['warn', (n) => `${n} trực quá ${settings.maxConsecWeekends} cuối tuần liên tiếp`],
    holiday: ['warn', (n) => `${n} có hơn một buổi trực lễ`],
    hmClash: ['warn', (n) => `${n} trực Hoàng Mai trùng ngày trực can thiệp/nhịp`],
  };
  for (const i of findIssues(ctx, m)) {
    if (!TEXT[i.code]) continue;
    const s = slotById.get(i.slotId);
    add(TEXT[i.code][0], i.code, `${at(s)}: ${TEXT[i.code][1](i.name)}`, s, i.col, i.name);
  }
  const counts = weekendCounts(ctx, m);
  for (const col of WARD) {
    // Người được nhận bù buổi còn thiếu từ tháng trước không bị tính là lệch.
    const owed = weekendOwed(ctx, counts[col]);
    const v = [...counts[col]].map(([n, [sat, sun]]) => [n, sat + sun - owed.get(n)]);
    if (!v.length) continue;
    const max = Math.max(...v.map(([, c]) => c)), min = Math.min(...v.map(([, c]) => c));
    if (max - min > settings.weekendSpread) {
      const who = v.filter(([, c]) => c === max).map(([n]) => n);
      add('warn', 'spread', `${COL_LABEL[col]}: cuối tuần/lễ chênh ${max - min} buổi, nhiều nhất là ${who.join(', ')}`, null, col);
    }
  }
  return out;
}
