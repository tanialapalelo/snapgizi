import { expect, test } from '@playwright/test'

// A 32 x 24 JPEG, enough for the browser to resize and the server to read.
const photo = {
  name: 'meal.jpg',
  mimeType: 'image/jpeg',
  buffer: Buffer.from('/9j/2wCEAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDIBCQkJDAsMGA0NGDIhHCEyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMv/AABEIABgAIAMBIgACEQEDEQH/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgsQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+gEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoLEQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/APKoNN6fLWnBpvT5a3INN6fLWnBpvT5a9arjfM5cvzHbUw4NN6fLWnBpvT5a3INN6fLWnBpvT5a8yrjfM+5y/MdtSrBpvT5a04NN6fLSwVpwdq8qrWkfieX4iegkGm9PlrTg03p8tLB2rTg7V5lWtI+5y/ET0P/Z', 'base64'),
}

// The QA stack only lets this invited email sign up (docker-compose.qa.yml).
const email = 'qa@example.com'
const password = 'correct horse battery'

test('scan two photos, check the meal, save it, and Today shows it', async ({ page, request }) => {
  // Create the account once; on a re-run the sign-up is refused and the login works.
  await request.post('/api/auth/signup', { data: { email, password } })

  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()

  // A new account answers the onboarding questions first.
  const aboutYou = page.getByRole('heading', { name: 'About you' })
  const today = page.getByRole('heading', { name: 'Today' })
  await aboutYou.or(today).waitFor()
  if (await aboutYou.isVisible()) {
    await page.getByLabel('Age').fill('30')
    await page.getByLabel('Height (cm)').fill('170')
    await page.getByLabel('Weight (kg)').fill('65')
    await page.getByRole('button', { name: 'See my targets' }).click()
    await page.getByRole('button', { name: 'Save targets' }).click()
    await expect(today).toBeVisible()
  }

  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Meal photo from camera').setInputFiles(photo)
  await expect(page.getByRole('button', { name: 'Add photo' })).toBeVisible()
  await page.getByLabel('Meal photo from camera').setInputFiles(photo)
  await expect(page.getByRole('img', { name: 'Photo 2' })).toBeVisible()
  await page.getByRole('button', { name: 'Analyze', exact: true }).click()

  // The recorded label reading: printed numbers, one question about the amount eaten.
  await expect(page.getByRole('heading', { name: 'Check meal' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('90')
  await page.getByRole('button', { name: '2 bars' }).click()
  await expect(page.getByRole('region', { name: 'Result' })).toContainText('180')
  await page.getByRole('button', { name: 'Snack', exact: true }).click()
  await page.getByRole('button', { name: 'Add to Snack · 180 kcal' }).click()

  await expect(today).toBeVisible()
  const row = page.getByRole('listitem').filter({ hasText: 'Fitbar Choco Delight' }).first()
  await expect(row).toContainText('180 kcal')
  await expect(row.getByRole('img')).toHaveCount(0) // the thumbnail is decorative (alt="")
  await expect(row.locator('img')).toHaveAttribute('src', /\/api\/meals\/.+\/thumbnail/)
})
