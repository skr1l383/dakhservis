import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // scrypt для чотирьох акаунтів у кожному файлі тестів інколи довше за 5 с на слабкому ноутбуці
    testTimeout: 20_000,
    // node:sqlite у Node 22 ще позначений експериментальним; попередження лише засмічує вивід
    execArgv: ['--disable-warning=ExperimentalWarning'],
  },
})
