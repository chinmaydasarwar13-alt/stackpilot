import { test, expect } from '@playwright/test';

test.describe('StackPilot End-to-End Suite', () => {
  test('zero-friction service catalog loads with AWS services immediately', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('AWS Cloud Services Catalog')).toBeVisible();
    await expect(page.getByText('Amazon EC2').first()).toBeVisible();
    await expect(page.getByText('Amazon S3').first()).toBeVisible();
    await expect(page.getByText('AWS IAM').first()).toBeVisible();
    await expect(page.getByText('Amazon VPC').first()).toBeVisible();
  });

  test('navigates across EC2, CLI, Labs, DevSecOps, and Architecture Builder', async ({ page }) => {
    await page.goto('/console/ec2');
    await expect(page.getByText(/EC2/i).first()).toBeVisible();

    await page.goto('/cli');
    await expect(page.getByText(/aws/i).first()).toBeVisible();

    await page.goto('/labs');
    await expect(page.getByText(/Lab/i).first()).toBeVisible();

    await page.goto('/devsecops');
    await expect(page.getByText(/Challenge/i).first()).toBeVisible();

    await page.goto('/architecture');
    await expect(page.locator('.react-flow')).toBeVisible();
  });

  test('full auth -> session reload -> PostgreSQL environment CRUD -> logout flow', async ({ page }) => {
    const email = `pw-${Date.now()}@stackpilot.test`;
    const password = `PwTest!${Date.now()}Aa`;

    await page.goto('/dashboard');
    await page.getByRole('button', { name: /Sign in \/ Create account/i }).first().click();

    await page.getByLabel('Name').fill('Playwright QA');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/Password/i).fill(password);
    await page.getByRole('button', { name: /Create account & sync progress/i }).click();

    await expect(page.getByText('Playwright QA')).toBeVisible();
    await expect(page.getByText('LEARNER')).toBeVisible();

    // Ensure NO session tokens are written to localStorage
    const rawStore = await page.evaluate(() => localStorage.getItem('cloudlab-sim-state-v1') || '');
    expect(rawStore).not.toContain(email);
    expect(rawStore).not.toContain('sessionToken');

    // Reload browser -> session restored from HttpOnly cookie
    await page.reload();
    await expect(page.getByText('Playwright QA')).toBeVisible();

    // Create environment in PostgreSQL
    await page.getByLabel('Remote environment name').fill('pw-env-1');
    await page.getByRole('button', { name: /Save current workspace/i }).click();
    await expect(page.getByText('pw-env-1')).toBeVisible();

    // Reload browser -> environment persisted in PostgreSQL
    await page.reload();
    await expect(page.getByText('pw-env-1')).toBeVisible();

    // Rename environment
    await page.getByLabel('Rename pw-env-1').click();
    await page.getByLabel('Edit environment name').fill('pw-env-renamed');
    await page.getByLabel('Confirm rename').click();
    await expect(page.getByText('pw-env-renamed')).toBeVisible();

    // Delete environment (accept confirm dialog)
    page.once('dialog', (d) => d.accept());
    await page.getByLabel('Delete pw-env-renamed').click();
    await expect(page.getByText('pw-env-renamed')).toBeHidden();

    // Logout
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page.getByText('Workspace Progress')).toBeVisible();
  });
});
