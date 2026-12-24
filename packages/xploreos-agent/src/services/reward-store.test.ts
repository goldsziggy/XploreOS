import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { RewardStoreService } from './reward-store.js';

function createDb() {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      display_name TEXT NOT NULL
    );
    INSERT INTO profiles (id, kind, display_name) VALUES ('child-explorer', 'child', 'Max');
  `);
  return sqlite;
}

test('RewardStoreService seeds starter items once and lets parents add, edit, hide, and delete custom items', () => {
  const sqlite = createDb();
  const store = new RewardStoreService(sqlite);
  store.ensureSchema();

  const initial = store.listItems(true);
  assert.ok(initial.length >= 4);
  assert.ok(initial.some((i) => i.title.includes('Chuck E. Cheese')));
  assert.ok(initial.some((i) => i.title.includes('Go Shopping')));

  // Re-running ensureSchema is idempotent
  store.ensureSchema();
  assert.equal(store.listItems(true).length, initial.length);

  // Parent creates a custom real-world toy
  const created = store.createItem({
    title: 'LEGO Pirate Ship',
    description: 'Pick out the LEGO set on Saturday!',
    priceCoins: 300,
    category: 'toy',
    icon: '🧱',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.item.priceCoins, 300);
  assert.equal(created.item.category, 'toy');

  // Parent updates price and hides item
  const updated = store.updateItem(created.item.id, { priceCoins: 275, active: false });
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.equal(updated.item.priceCoins, 275);
  assert.equal(updated.item.active, false);

  // Kid list excludes inactive items
  assert.equal(store.listItems(false).some((i) => i.id === created.item.id), false);
  assert.equal(store.listItems(true).some((i) => i.id === created.item.id), true);

  // Parent deletes custom item
  const deleted = store.deleteItem(created.item.id);
  assert.equal(deleted.ok, true);
  assert.equal(store.getItem(created.item.id), null);

  sqlite.close();
});

test('RewardStoreService redeems items, enforces balance, and supports parent fulfill and refund', () => {
  const sqlite = createDb();
  const store = new RewardStoreService(sqlite);
  store.ensureSchema();

  const created = store.createItem({
    title: 'Trip to Chuck E. Cheese',
    priceCoins: 100,
    category: 'outing',
    icon: '🍕',
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  let balance = 80;
  // Insufficient balance rejected
  const failBuy = store.redeemItem({
    profileId: 'child-explorer',
    itemId: created.item.id,
    currentBalance: balance,
    deductCoins: (delta) => {
      balance += delta;
      return balance;
    },
  });
  assert.equal(failBuy.ok, false);
  assert.equal(balance, 80);

  // Give enough coins and redeem
  balance = 150;
  const buy = store.redeemItem({
    profileId: 'child-explorer',
    itemId: created.item.id,
    currentBalance: balance,
    deductCoins: (delta) => {
      balance += delta;
      return balance;
    },
  });
  assert.equal(buy.ok, true);
  if (!buy.ok) return;
  assert.equal(buy.balance, 50);
  assert.equal(buy.redemption.status, 'pending');
  assert.equal(buy.redemption.childName, 'Max');

  // Parent refunds ticket -> coins return
  const refunded = store.resolveRedemption({
    id: buy.redemption.id,
    action: 'refund',
    creditCoins: (_pid, delta) => {
      balance += delta;
      return balance;
    },
  });
  assert.equal(refunded.ok, true);
  if (!refunded.ok) return;
  assert.equal(refunded.redemption.status, 'refunded');
  assert.equal(balance, 150);

  // Cannot resolve an already resolved ticket
  const doubleResolve = store.resolveRedemption({
    id: buy.redemption.id,
    action: 'fulfill',
  });
  assert.equal(doubleResolve.ok, false);

  // Buy again and fulfill
  const buy2 = store.redeemItem({
    profileId: 'child-explorer',
    itemId: created.item.id,
    currentBalance: balance,
    deductCoins: (delta) => {
      balance += delta;
      return balance;
    },
  });
  assert.equal(buy2.ok, true);
  if (!buy2.ok) return;

  const fulfilled = store.resolveRedemption({
    id: buy2.redemption.id,
    action: 'fulfill',
  });
  assert.equal(fulfilled.ok, true);
  if (!fulfilled.ok) return;
  assert.equal(fulfilled.redemption.status, 'fulfilled');
  assert.ok(fulfilled.redemption.resolvedAt);

  sqlite.close();
});
