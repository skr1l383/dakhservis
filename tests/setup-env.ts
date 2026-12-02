// Виконується перед кожним файлом тестів, ще до того, як він імпортує src/config.ts.
// Кожен файл тестів отримує свою тимчасову папку даних: фото з тестів не потрапляють у
// справжню data/, а тести, що йдуть паралельно, не бачать файлів один одного.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeEach } from 'vitest'

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dakhservis-test-'))
process.env.DATA_DIR = dataDir

// База в кожному тесті нова (createTestApp), тож і фото з попереднього тесту лишатися не повинні.
// Тести одного файлу йдуть по черзі, тому чистити спільну для файлу папку безпечно.
beforeEach(() => {
  fs.rmSync(path.join(dataDir, 'uploads'), { recursive: true, force: true })
})

afterAll(() => {
  fs.rmSync(dataDir, { recursive: true, force: true })
})
