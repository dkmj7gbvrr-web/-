import { assert, setupHousehold, collectPageErrors } from './helpers.js';

// Covers: 翌月の請求として扱う -- a manual override letting the user push a
// single expense one billing cycle forward even when its NATURAL cycle is
// still open (the automatic rollover in determineExpenseBillingCycle() only
// kicks in once that natural cycle is already fully settled, which doesn't
// cover a card that posts a transaction to the next statement outright).
export async function run({ browser, baseUrl }) {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = collectPageErrors(page);
  try {
    await setupHousehold(page, baseUrl);
    await page.click('[data-action="switch-tab"][data-tab="settings"]');
    await page.waitForTimeout(150);
    await page.fill('#setting-closing-day', '6');
    await page.locator('#setting-closing-day').dispatchEvent('change');
    await page.waitForTimeout(150);
    await page.click('[data-action="switch-tab"][data-tab="expenses"]');
    await page.waitForTimeout(150);

    // 10月締め分 (Oct7-Nov6) is still OPEN -- nothing settled yet, so the
    // automatic rollover in determineExpenseBillingCycle() would NOT fire
    // on its own for a plain date like this.
    await page.click('[data-action="add-expense"]');
    await page.waitForTimeout(300);
    await page.fill('#expense-memo', '12/5払いだが来月請求分');
    await page.fill('#expense-date', '2026-12-05');
    await page.fill('#expense-amount', '7000');
    await page.click('[data-action="select-split-type"][data-type="equal"]');
    // --- チェックを入れずに保存すると、通常どおり自然なサイクル(11月締め分)になる ---
    await page.click('[data-action="save-expense"]');
    await page.waitForTimeout(300);
    let row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    let rowText = await row.innerText();
    assert(!rowText.includes('翌月請求分'), 'チェックを入れずに保存すると、通常の自然なサイクルのまま（翌月請求分の印は付かない）: ' + rowText);

    // --- 編集してチェックを入れると、1サイクル後ろに回る ---
    await row.click();
    await page.waitForTimeout(300);
    const checkboxBeforeToggle = await page.locator('#expense-next-cycle-override').isChecked();
    assert(checkboxBeforeToggle === false, '「翌月の請求として扱う」は初期状態ではオフ: ' + checkboxBeforeToggle);
    await page.click('[data-action="toggle-expense-next-cycle"]');
    await page.waitForTimeout(100);
    await page.click('[data-action="save-expense"]');
    await page.waitForTimeout(300);
    row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    rowText = await row.innerText();
    assert(rowText.includes('翌月請求分'), 'チェックを入れて保存すると「翌月請求分」の印が付く: ' + rowText);

    const toggles = await page.locator('[data-action="toggle-expense-cycle"]').all();
    for (const t of toggles) {
      const expanded = await t.getAttribute('aria-expanded');
      if (expanded !== 'true') await t.click();
    }
    await page.waitForTimeout(150);
    const expensesText = await page.locator('#expenses-list').innerText();
    // 2026-12-05 の自然なサイクルは「11月締め分」(Nov7-Dec6)。チェックを
    // 入れると1つ後ろの「12月締め分」(Dec7-Jan6)に移動するはず。
    assert(/12月締め分[\s\S]*?12\/5払いだが来月請求分/.test(expensesText), 'チェックを入れると実際に1つ後ろの締め（12月締め分）のグループに移動する: ' + expensesText);

    // --- もう一度編集してチェックを外すと、元の自然なサイクルに戻る ---
    row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    await row.click();
    await page.waitForTimeout(300);
    const checkboxAfterReopen = await page.locator('#expense-next-cycle-override').isChecked();
    assert(checkboxAfterReopen === true, '再度開くとチェックが入った状態で表示される: ' + checkboxAfterReopen);
    await page.click('[data-action="toggle-expense-next-cycle"]');
    await page.waitForTimeout(100);
    await page.click('[data-action="save-expense"]');
    await page.waitForTimeout(300);
    row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    rowText = await row.innerText();
    assert(!rowText.includes('翌月請求分'), 'チェックを外して保存すると、元の自然なサイクルに戻る（印が消える）: ' + rowText);

    // --- メモだけ直す等、チェックも日付も変えない編集では、既存のbillingYmに影響しない ---
    // (先にもう一度チェックを入れて「翌月請求分」の状態にしておく)
    await row.click();
    await page.waitForTimeout(300);
    await page.click('[data-action="toggle-expense-next-cycle"]');
    await page.waitForTimeout(100);
    await page.click('[data-action="save-expense"]');
    await page.waitForTimeout(300);
    row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    await row.click();
    await page.waitForTimeout(300);
    await page.fill('#expense-note', 'メモの備考だけ追記');
    await page.click('[data-action="save-expense"]');
    await page.waitForTimeout(300);
    row = await page.locator('#expenses-list .row', { hasText: '12/5払いだが来月請求分' });
    rowText = await row.innerText();
    assert(rowText.includes('翌月請求分'), '日付もチェックも変えない無関係な編集では、翌月請求分の状態が維持される: ' + rowText);

    assert(errors.length === 0, 'ページ上でconsole/pageエラーが発生していない: ' + errors.join(' | '));
  } finally {
    await page.close();
  }
}
