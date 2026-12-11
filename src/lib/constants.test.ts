import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ASSET_TAB_ORDER,
  getAssetTabOrder,
  toggleAssetTabVisibility,
  getOfficialTaxBrackets,
  AssetTabId,
} from './constants';

describe('Asset tab ordering and visibility rules', () => {
  describe('getAssetTabOrder', () => {
    it('returns default order when stored value is empty or undefined', () => {
      assert.deepEqual(getAssetTabOrder(undefined), DEFAULT_ASSET_TAB_ORDER);
      assert.deepEqual(getAssetTabOrder([]), DEFAULT_ASSET_TAB_ORDER);
    });

    it('preserves custom order when all tabs are present', () => {
      assert.deepEqual(getAssetTabOrder(['crypto', 'cash', 'investments']), [
        'crypto',
        'cash',
        'investments',
      ]);
    });

    it('appends missing tabs in default order when stored list is partial', () => {
      assert.deepEqual(getAssetTabOrder(['crypto']), ['crypto', 'cash', 'investments']);
    });

    it('filters invalid entries and deduplicates repeated tabs', () => {
      const corrupted: AssetTabId[] = ['investments', 'unknown' as AssetTabId, 'investments', 'cash'];
      assert.deepEqual(getAssetTabOrder(corrupted), ['investments', 'cash', 'crypto']);
    });
  });

  describe('toggleAssetTabVisibility', () => {
    it('blocks hiding a visible tab that contains active assets', () => {
      assert.equal(toggleAssetTabVisibility('cash', [], true), null);
    });

    it('allows hiding a visible tab when it has no active assets', () => {
      assert.deepEqual(toggleAssetTabVisibility('crypto', [], false), ['crypto']);
    });

    it('allows unhiding a hidden tab regardless of active assets', () => {
      assert.deepEqual(toggleAssetTabVisibility('investments', ['investments', 'crypto'], true), [
        'crypto',
      ]);
      assert.deepEqual(toggleAssetTabVisibility('crypto', ['crypto'], false), []);
    });
  });
});

describe('getOfficialTaxBrackets (ст. 224 НК РФ)', () => {
  it('returns 2-tier scale for 2024 and earlier', () => {
    const b2024 = getOfficialTaxBrackets(2024);
    assert.equal(b2024.length, 2);
    assert.equal(b2024[0].limit, 5_000_000);
    assert.equal(b2024[0].rate, 0.13);
    assert.equal(b2024[1].limit, Infinity);
    assert.equal(b2024[1].rate, 0.15);
  });

  it('returns 5-tier FNS scale for 2025, 2026 and future years as fresh copies', () => {
    const b2026 = getOfficialTaxBrackets(2026);
    const b2027 = getOfficialTaxBrackets(2027);
    assert.deepEqual(
      b2026.map((b) => [b.limit, b.rate]),
      [
        [2_400_000, 0.13],
        [5_000_000, 0.15],
        [20_000_000, 0.18],
        [50_000_000, 0.20],
        [Infinity, 0.22],
      ]
    );
    assert.deepEqual(b2027, b2026);
    b2026[0].limit = 999;
    assert.equal(getOfficialTaxBrackets(2026)[0].limit, 2_400_000);
  });
});

