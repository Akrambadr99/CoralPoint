import{expect,test}from'@playwright/test';test('LedgerSpring exposes routed enterprise workflows',async({page})=>{await page.goto('/');await expect(page.getByRole('heading',{name:'LedgerSpring command center'})).toBeVisible();await page.getByRole('link',{name:'Operations'}).click();await expect(page.getByRole('region',{name:'Reconciliation preview'})).toBeVisible();await page.getByRole('link',{name:'Workflows'}).click();await expect(page.getByRole('heading',{name:'Workflow catalog'})).toBeVisible();await page.getByRole('link',{name:'Data model'}).click();await expect(page.getByRole('heading',{name:'Connected data model'})).toBeVisible();await page.getByRole('link',{name:'Data tools'}).click();await expect(page.getByRole('heading',{name:'Import and recovery tools'})).toBeVisible();await page.getByRole('textbox',{name:'Workspace JSON'}).fill('{}');await page.getByRole('button',{name:'Preview import'}).click();await expect(page.getByRole('alert')).toContainText('not a compatible');await page.getByRole('link',{name:'Activity',exact:true}).click();await expect(page.getByRole('heading',{name:'Operational activity'})).toBeVisible()})

test('settlement recovery approves and posts a replacement without changing the original debit', async ({ page }) => {
    await page.goto('/operations');
    const actor = page.getByRole('combobox', { name: 'Current actor' });
    const action = async (name: string) => page.getByRole('button', { name, exact: true }).click();
    const save = async () => { await action('Save command'); await expect(page.getByRole('dialog')).toHaveCount(0); };
    await page.getByRole('button', { name: /^Payment batches/ }).click();
    await actor.selectOption('actor-2'); await action('Approve payment'); await save();
    await actor.selectOption('actor-0'); await action('Release and post payment'); await save();
    await action('Settle payment'); await save();
    await actor.selectOption('actor-1'); await action('Request settlement recovery');
    await page.getByRole('textbox', { name: 'Replacement beneficiary', exact: true }).fill('fp:acme:corrected');
    await page.getByRole('textbox', { name: 'Recovery reason', exact: true }).fill('Correct the supplier bank destination.'); await save();
    await page.getByRole('button', { name: /^Settlement recoveries/ }).click();
    await expect(page.getByRole('button', { name: 'Approve settlement recovery', exact: true })).toHaveCount(0);
    await actor.selectOption('actor-2'); await action('Approve settlement recovery'); await save();
    await actor.selectOption('actor-0'); await action('Execute settlement recovery'); await save();
    await expect(page.locator('.detail-title')).toContainText('completed');
    await page.reload();
    await page.getByRole('button', { name: /^Ledger entries/ }).click();
    await expect(page.locator('.list .row')).toHaveCount(2);
    await expect(page.locator('.detail-title')).toContainText('posted');
    await page.getByRole('button', { name: /^Payment batches/ }).click();
    await page.getByRole('button', { name: /^September supplier run/ }).click();
    await expect(page.locator('.detail-title')).toContainText('reversed');
    await page.getByRole('button', { name: /^Replacement · September/ }).click();
    await action('Release and post payment'); await save();
    await expect(page.locator('.detail-title')).toContainText('released');
});
