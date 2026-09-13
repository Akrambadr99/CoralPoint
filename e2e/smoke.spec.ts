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


test('close freezes late statement entry and reopening retains the draft for retry', async ({page}) => {
 await page.goto('/operations');const dialog=page.getByRole('dialog');const panel=page.getByRole('region',{name:'Period close control'});
 const save=async()=>{await dialog.getByRole('button',{name:'Save command',exact:true}).click();await expect(dialog).toHaveCount(0);};
 await panel.getByRole('button',{name:'Run: Close reconciliation cycle',exact:true}).click();
 await dialog.getByLabel('Close note',{exact:true}).fill('All settlement evidence reviewed for this cycle.');
 await dialog.getByRole('button',{name:'Save command',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Settle all');await page.keyboard.press('Escape');
 await page.getByRole('button',{name:/^Payment batches/}).click();
 for(const name of ['Approve payment','Release and post payment','Settle payment']){await page.getByRole('button',{name,exact:true}).click();await save();}
 await panel.getByRole('button',{name:'Run: Close reconciliation cycle',exact:true}).click();await dialog.getByLabel('Close note',{exact:true}).fill('All settlement evidence reviewed for this cycle.');await save();
 await page.getByRole('button',{name:/^Bank statement lines/}).click();await page.getByRole('button',{name:'Create bank statement lines',exact:true}).click();
 await dialog.getByLabel('Record title',{exact:true}).fill('Late bank statement');await dialog.getByRole('combobox',{name:'Cash account',exact:true}).selectOption('account-1');
 await dialog.getByLabel('Absolute amount (cents)',{exact:true}).fill('450000');await dialog.getByLabel('Bank reference',{exact:true}).fill('PAY-batch-1');
 await dialog.getByRole('button',{name:'Save command',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Reopen reconciliation');await expect(dialog.getByLabel('Bank reference',{exact:true})).toHaveValue('PAY-batch-1');await page.keyboard.press('Escape');
 await panel.getByRole('button',{name:'Run: Reopen reconciliation cycle',exact:true}).click();await dialog.getByLabel('Reopening reason',{exact:true}).fill('Late bank statement requires additional reconciliation.');await save();
 await page.reload();await expect(panel).toContainText('reopened');await expect(page.locator('.detail-title')).toContainText('open');
});

test('statement import uniquely matches the posted payment and persists its link',async({page})=>{
 await page.goto('/operations');const actor=page.getByRole('combobox',{name:'Current actor'});const dialog=page.getByRole('dialog');
 const save=async()=>{await dialog.getByRole('button',{name:'Save command',exact:true}).click();await expect(dialog).toHaveCount(0);};
 await page.getByRole('button',{name:/^Payment batches/}).click();await actor.selectOption('actor-2');
 await page.getByRole('button',{name:'Approve payment',exact:true}).click();await save();await actor.selectOption('actor-0');
 await page.getByRole('button',{name:'Release and post payment',exact:true}).click();await save();
 await page.getByRole('button',{name:/^Cash accounts/}).click();await page.getByRole('button',{name:'Import bank statement line',exact:true}).click();
 await dialog.getByLabel('Statement amount (cents)',{exact:true}).fill('450000');
 await dialog.getByRole('combobox',{name:'Statement direction',exact:true}).selectOption('debit');
 await dialog.getByLabel('Statement reference',{exact:true}).fill('BANK-SEP-001');await save();
 await page.reload();await page.getByRole('button',{name:/^Bank statement lines/}).click();
 await expect(page.locator('.detail-title')).toContainText('matched');
 await expect(page.locator('.detail')).toContainText('Payment · September supplier run');
 await expect(page.locator('.detail')).toContainText('BANK-SEP-001');
});


test('account transfer posts paired ledger entries after maker and checker actions', async ({ page }) => {
    await page.goto('/operations');
    const actor = page.getByRole('combobox', { name: 'Current actor' });
    const dialog = page.getByRole('dialog');
    const save = async () => { await dialog.getByRole('button', { name: 'Save command', exact: true }).click();await expect(dialog).toHaveCount(0); };
    await page.getByRole('button', { name: 'Create cash accounts', exact: true }).click();
    await dialog.getByLabel('Record title', { exact: true }).fill('Payroll receiving account');
    await dialog.getByRole('spinbutton', { name: 'Opening balance (cents)', exact: true }).fill('0');await save();
    await actor.selectOption('actor-1');
    await page.getByRole('button', { name: 'Request account transfer', exact: true }).click();
    await dialog.getByRole('combobox', { name: 'Receiving account', exact: true }).selectOption({ label: 'Payroll receiving account' });
    await dialog.getByRole('spinbutton', { name: 'Transfer amount (cents)', exact: true }).fill('100000');
    await dialog.getByLabel('Transfer reference', { exact: true }).fill('PAYROLL-UI-01');await save();
    await page.getByRole('button', { name: /^Account transfers/ }).click();
    await actor.selectOption('actor-2');
    await page.getByRole('button', { name: 'Approve account transfer', exact: true }).click();await save();
    await actor.selectOption('actor-0');
    await page.getByRole('button', { name: 'Post approved transfer', exact: true }).click();await save();
    await page.reload();await page.getByRole('button', { name: /^Account transfers/ }).click();
    await expect(page.locator('.detail-title')).toContainText('posted');
    await page.getByRole('button', { name: /^Ledger entries/ }).click();
    await expect(page.locator('.list .row')).toHaveCount(2);
    await expect(page.locator('.list')).toContainText('Transfer debit');
    await expect(page.locator('.list')).toContainText('Transfer credit');
});

test('balanced journal follows maker checker posting and persists', async ({ page }) => {
  await page.goto('/control-ledger');
  const role = page.getByRole('combobox', { name: 'Finance role' });
  await page.getByRole('button', { name: 'Draft balanced journal' }).click();
  await page.getByRole('button', { name: 'Submit journal' }).click();
  await role.selectOption('Approver');
  await page.getByRole('button', { name: 'Approve journal' }).click();
  await role.selectOption('Controller');
  await page.getByRole('button', { name: 'Post journal' }).click();
  await expect(page.getByRole('status')).toContainText('Journal posted');
  await page.reload();
  await expect(page.getByText('posted · operating 510000 cents')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Control ledger history' })).toContainText('journal-posted');
});

test('forecast funding posts paired entries after three-party approval',async({page})=>{await page.goto('/liquidity-control');const role=page.getByLabel('Liquidity-control role');await page.getByRole('button',{name:'Request forecast funding'}).click();await role.selectOption('Approver');await page.getByRole('button',{name:'Approve forecast funding'}).click();await role.selectOption('Controller');await page.getByRole('button',{name:'Release forecast funding'}).click();await page.reload();await expect(page.getByRole('heading',{name:'Funding request'}).locator('xpath=ancestor::section')).toContainText('released');await expect(page.getByRole('heading',{name:'Cash position'}).locator('xpath=ancestor::section')).toContainText('2 paired ledger entries');await expect(page.getByRole('region',{name:'Liquidity-control history'})).toContainText('funding-released')});

test('owned reconciliation exception posts and matches an approved adjustment',async({page})=>{await page.goto('/reconciliation-control');const role=page.getByLabel('Reconciliation-control role');await page.getByRole('button',{name:'Import unmatched statement'}).click();await role.selectOption('Auditor');await page.getByRole('button',{name:'Claim exception'}).click();await page.getByRole('button',{name:'Propose ledger adjustment'}).click();await role.selectOption('Approver');await page.getByRole('button',{name:'Approve ledger adjustment'}).click();await role.selectOption('Controller');await page.getByRole('button',{name:'Post and match adjustment'}).click();await page.reload();await expect(page.getByRole('heading',{name:'Statement exception'}).locator('xpath=ancestor::section')).toContainText('matched · resolved');await expect(page.getByRole('region',{name:'Reconciliation-control history'})).toContainText('adjustment-posted')});

test('certified close opens an approved post-close adjustment window',async({page})=>{await page.goto('/period-governance');const role=page.getByLabel('Period-governance role');await page.getByRole('button',{name:'Prepare close evidence'}).click();await role.selectOption('Auditor');await page.getByRole('button',{name:'Certify close evidence'}).click();await role.selectOption('Approver');await page.getByRole('button',{name:'Close accounting period'}).click();await role.selectOption('Payment Maker');await page.getByRole('button',{name:'Request post-close adjustment'}).click();await role.selectOption('Auditor');await page.getByRole('button',{name:'Approve post-close adjustment'}).click();await role.selectOption('Controller');await page.getByRole('button',{name:'Open adjustment window'}).click();await page.reload();await expect(page.getByRole('heading',{name:'Close certification'}).locator('xpath=ancestor::section')).toContainText('adjustment-open');await expect(page.getByRole('region',{name:'Period-governance history'})).toContainText('adjustment-window-opened')});
test('beneficiary change requires three-party review and cooling before activation',async({page})=>{await page.goto('/beneficiary-control');const role=page.getByRole('combobox',{name:'Beneficiary role'});await page.getByRole('button',{name:'Request beneficiary change'}).click();await role.selectOption('Compliance');await page.getByRole('button',{name:'Verify beneficiary change'}).click();await role.selectOption('Treasury Checker');await page.getByRole('button',{name:'Approve beneficiary change'}).click();await role.selectOption('Treasury Maker');await page.getByRole('button',{name:'Activate beneficiary after cooling'}).click();await page.reload();await expect(page.getByRole('heading',{name:'GB00-NEW-200'})).toBeVisible();await expect(page.getByRole('list',{name:'Beneficiary history'})).toContainText('beneficiary-change-activated')});
test('reconciled settlement closes and recovers a returned payment with immutable postings',async({page})=>{await page.goto('/settlement-close');const role=page.getByRole('combobox',{name:'Settlement role'});await page.getByRole('button',{name:'Prepare settlement close'}).click();await role.selectOption('Reconciliation Analyst');await page.getByRole('button',{name:'Reconcile settlement statement'}).click();await role.selectOption('Approver');await page.getByRole('button',{name:'Certify settlement close'}).click();await role.selectOption('Treasury Operator');await page.getByRole('button',{name:'Execute settlement'}).click();await page.getByRole('button',{name:'Record returned payment'}).click();await role.selectOption('Controller');await page.getByRole('button',{name:'Recover returned payment'}).click();await expect(page.getByRole('status')).toContainText('recovered');await page.reload();await expect(page.getByText(/recovered · period closed · account 300000/)).toBeVisible();await expect(page.getByText('3 immutable postings')).toBeVisible();await expect(page.getByRole('region',{name:'Settlement close history'})).toContainText('returned-payment-recovered')});
test('chargeback recovery moves restricted funds through maker checker custody',async({page})=>{await page.goto('/chargeback-reserve');const role=page.getByRole('combobox',{name:'Chargeback role'});await page.getByRole('button',{name:'Open chargeback case'}).click();await role.selectOption('Risk Officer');await page.getByRole('button',{name:'Assess chargeback exposure'}).click();await role.selectOption('Treasury Maker');await page.getByRole('button',{name:'Place chargeback reserve'}).click();await role.selectOption('Treasury Checker');await page.getByRole('button',{name:'Approve chargeback recovery'}).click();await role.selectOption('Treasury Maker');await page.getByRole('button',{name:'Recover chargeback'}).click();await page.reload();await expect(page.getByText(/recovered · case recovered · version 7/)).toBeVisible();await expect(page.getByText(/Account available 225000 · restricted 0/)).toBeVisible();await expect(page.getByText('2 immutable postings')).toBeVisible();await expect(page.getByRole('list',{name:'Chargeback history'})).toContainText('chargeback-recovered')});

test('settles an independently approved treasury sweep',async({page})=>{await page.goto('/treasury-sweeps');await page.getByRole('button',{name:'Draft treasury sweep'}).click();await page.getByLabel('Treasury role').selectOption('Cash Manager');await page.getByRole('button',{name:'Validate cash position'}).click();await page.getByLabel('Treasury role').selectOption('Treasury Approver');await page.getByRole('button',{name:'Approve treasury sweep'}).click();await page.getByLabel('Treasury role').selectOption('Settlement Operator');await page.getByRole('button',{name:'Settle treasury sweep'}).click();await expect(page.getByRole('status')).toContainText('Treasury sweep settled');});

test('settles a confirmed foreign exchange hedge',async({page})=>{await page.goto('/fx-exposure');await page.getByRole('button',{name:'Draft full hedge'}).click();await page.getByLabel('FX role').selectOption('Treasury Dealer');await page.getByRole('button',{name:'Execute FX deal'}).click();await page.getByLabel('FX role').selectOption('Risk Approver');await page.getByRole('button',{name:'Approve FX hedge'}).click();await page.getByLabel('FX role').selectOption('Settlement Officer');await page.getByRole('button',{name:'Confirm counterparty'}).click();await page.getByRole('button',{name:'Settle FX hedge'}).click();await expect(page.getByRole('status')).toContainText('FX hedge settled');await expect(page.getByText('EUR hedge receivable',{exact:false})).toBeVisible();});

test('recovers and reconciles a partially rejected payment run',async({page})=>{await page.goto('/payment-runs');const role=page.getByLabel('Payment-run role');await page.getByRole('button',{name:'Create due payment run'}).click();await role.selectOption('Beneficiary Reviewer');await page.getByRole('button',{name:'Verify run beneficiaries'}).click();await role.selectOption('Payments Approver');await page.getByRole('button',{name:'Approve payment run'}).click();await role.selectOption('Bank Operator');await page.getByRole('button',{name:'Submit payment run'}).click();await page.getByRole('button',{name:'Apply partial bank result'}).click();await role.selectOption('Payments Approver');await page.getByRole('button',{name:'Approve rejected recovery'}).click();await role.selectOption('Bank Operator');await page.getByRole('button',{name:'Settle payment recovery'}).click();await role.selectOption('Reconciliation Analyst');await page.getByRole('button',{name:'Reconcile payment run'}).click();await expect(page.getByRole('status')).toContainText('Payment run reconciled');await expect(page.getByText('2 immutable ledger postings')).toBeVisible();});
test('pays and reconciles an independently approved expense claim',async({page})=>{await page.goto('/expense-reimbursements');const role=page.getByLabel('Expense role');await page.getByRole('button',{name:'Submit expense claim'}).click();await role.selectOption('Expense Auditor');await page.getByRole('button',{name:'Verify expense receipts'}).click();await role.selectOption('Line Manager');await page.getByRole('button',{name:'Approve expense as manager'}).click();await role.selectOption('Finance Approver');await page.getByRole('button',{name:'Approve expense finance'}).click();await role.selectOption('Payments Operator');await page.getByRole('button',{name:'Pay expense reimbursement'}).click();await role.selectOption('Expense Auditor');await page.getByRole('button',{name:'Reconcile expense payment'}).click();await expect(page.getByRole('status')).toContainText('Expense payment reconciled');await expect(page.getByText(/Total 17000 cents · cash 483000 · postings 2/)).toBeVisible();});
test('withholds remits and reconciles a jurisdiction tax filing',async({page})=>{await page.goto('/tax-remittance');const role=page.getByLabel('Tax role');await page.getByRole('button',{name:'Prepare withholding'}).click();await role.selectOption('Tax Reviewer');await page.getByRole('button',{name:'Validate withholding'}).click();await role.selectOption('Finance Controller');await page.getByRole('button',{name:'Approve tax filing'}).click();await role.selectOption('Treasury Operator');await page.getByRole('button',{name:'Remit withholding'}).click();await role.selectOption('Reconciliation Analyst');await page.getByRole('button',{name:'Reconcile tax filing'}).click();await page.reload();await expect(page.getByText(/2026-Q3 · reconciled/)).toBeVisible();await expect(page.getByText(/Liability 16000 · cash 484000 · postings 3/)).toBeVisible();await expect(page.getByText(/INV-201 · gross 100000 · withheld 10000 · net 90000/)).toBeVisible();});
test('capitalizes accepted equipment and schedules exact depreciation',async({page})=>{await page.goto('/asset-capitalization');const role=page.getByLabel('Asset role');await page.getByRole('button',{name:'Propose asset capitalization'}).click();await role.selectOption('Procurement Auditor');await page.getByRole('button',{name:'Verify capitalization receipt'}).click();await role.selectOption('Finance Controller');await page.getByRole('button',{name:'Approve capitalization policy'}).click();await role.selectOption('Asset Custodian');await page.getByRole('button',{name:'Register capital asset'}).click();await role.selectOption('GL Accountant');await page.getByRole('button',{name:'Post asset capitalization'}).click();await role.selectOption('Fixed Asset Accountant');await page.getByRole('button',{name:'Schedule asset depreciation'}).click();await page.reload();await expect(page.getByText(/INV-EQUIP-88 · scheduled/)).toBeVisible();await expect(page.getByText(/Assets 1 · postings 2 · schedules 1/)).toBeVisible();await expect(page.getByText(/Monthly depreciation 10000 · final 10000/)).toBeVisible();});
test('posts a supported customer credit and reopens compliant exposure',async({page})=>{await page.goto('/customer-credit');const role=page.getByLabel('Customer credit role');await page.getByRole('button',{name:'Assess customer exposure'}).click();await role.selectOption('Customer');await page.getByRole('button',{name:'Submit invoice dispute'}).click();await role.selectOption('Collections Manager');await page.getByRole('button',{name:'Review credit dispute'}).click();await role.selectOption('Finance Controller');await page.getByRole('button',{name:'Approve customer credit'}).click();await role.selectOption('GL Accountant');await page.getByRole('button',{name:'Post customer credit'}).click();await role.selectOption('Credit Analyst');await page.getByRole('button',{name:'Reopen customer account'}).click();await expect(page.getByRole('status')).toContainText('reopened within its limit');await page.reload();await expect(page.getByText(/ACCOUNT-210 · closed/)).toBeVisible();await expect(page.getByText(/Account active · exposure 100000 · limit 100000/)).toBeVisible();await expect(page.getByText(/Invoice adjusted · outstanding 10000/)).toBeVisible();await expect(page.getByText(/Approved credit 20000 · immutable postings 1/)).toBeVisible();});
test('preserves overdue selection and posts a multi-invoice receipt allocation',async({page})=>{await page.goto('/collections-allocation');await page.getByLabel('Invoice filter').selectOption('overdue');await page.getByLabel('Select INV-410').check();await page.getByLabel('Select INV-411').check();await page.getByLabel('Collections role').selectOption('Bank Data Analyst');await page.getByRole('button',{name:'Refresh bank receipts'}).click();await expect(page.getByLabel('Select INV-410')).toBeChecked();await page.getByLabel('Collections role').selectOption('Collections Analyst');await page.getByRole('button',{name:'Create allocation batch'}).click();await page.getByLabel('Collections role').selectOption('Collections Checker');await page.getByRole('button',{name:'Approve allocation batch'}).click();await page.getByLabel('Collections role').selectOption('GL Accountant');await page.getByRole('button',{name:'Post allocation batch'}).click();await expect(page.getByRole('status')).toContainText('posted atomically');await page.reload();await expect(page.getByText(/ALLOCATION-770 · posted/)).toBeVisible();await expect(page.getByText(/Receipt RECEIPT-770 · unallocated 0/)).toBeVisible();await expect(page.getByText(/Accounts receivable 120000 · unapplied receipts 0/)).toBeVisible();await expect(page.getByText('Immutable postings 2')).toBeVisible();});
