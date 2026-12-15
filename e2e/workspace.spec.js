const { test, expect } = require('@playwright/test')
const { randomUUID } = require('node:crypto')

async function signIn(page, request, api) {
  const email = `student-${randomUUID()}@example.test`
  const password = randomUUID()
  const response = await request.post(api + '/auth/register', {
    data: { email, password, fullName: 'Test Student', role: 'STUDENT' },
  })
  await expect(response).toBeOK()

  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Your AI Agent/ })).toBeVisible()
  await page.getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL('/dashboard')
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
}

test.beforeEach(async ({ page, request }, testInfo) => {
  await signIn(page, request, testInfo.config.metadata.api)
})

test('the student can sign in from the public landing page', async ({ page }) => {
  await page.reload()
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible()
  await expect(page).toHaveURL('/dashboard')
})

async function proposeTask(page, title) {
  const navigation = page.getByRole('navigation', { name: 'Main navigation' })
  await navigation.getByRole('link', { name: 'Agent Workspace' }).click()
  await expect(page).toHaveURL('/agent')
  const approvals = page.getByRole('region', { name: 'Pending Approvals' })
  await expect(approvals.getByText('No action awaiting approval')).toBeVisible()
  await page.getByLabel('Instruction for the agent').fill('Create a task to ' + title)
  await page.getByRole('button', { name: 'Run with Agent' }).click()
  const card = approvals.getByRole('article').filter({ hasText: title })
  await expect(card.getByRole('heading')).toContainText(title)
  await expect(card.getByRole('button', { name: 'Approve' })).toBeEnabled()
  return card
}

test('approving a pending plan creates one visible task', async ({ page }) => {
  const title = 'Prepare the DevOps presentation'
  const card = await proposeTask(page, title)
  await card.getByRole('button', { name: 'Approve' }).click()
  await expect(page.getByText(/was created and verified in the database/)).toBeVisible()
  await page.getByRole('link', { name: 'My Tasks', exact: true }).click()
  await expect(page).toHaveURL('/tasks')
  await expect(page.getByRole('heading').filter({ hasText: title })).toBeVisible()
})

test('rejecting a pending plan leaves the task list empty', async ({ page }) => {
  const card = await proposeTask(page, 'Draft an alternative outline')
  await card.getByRole('button', { name: 'Reject' }).click()
  await expect(page.getByText(/You rejected this proposed action/)).toBeVisible()
  await page.getByRole('link', { name: 'My Tasks', exact: true }).click()
  await expect(page).toHaveURL('/tasks')
  await expect(page.getByRole('heading', { name: 'No tasks yet' })).toBeVisible()
})
