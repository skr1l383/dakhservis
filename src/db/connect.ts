// База SQLite через вбудований у Node.js модуль node:sqlite: нічого ставити не треба,
// уся база лежить в одному файлі data/dakhservis.db.
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { SCHEMA } from './schema.ts'

let db: DatabaseSync | null = null

/** Відкриває базу і створює таблиці, яких ще немає. ':memory:' - для тестів. */
export function initDb(file: string): DatabaseSync {
  db?.close()
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  db = new DatabaseSync(file)
  db.exec('PRAGMA foreign_keys = ON')
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  db.exec(SCHEMA)
  return db
}

export function getDb(): DatabaseSync {
  if (!db) throw new Error('База не відкрита: спершу викличте initDb()')
  return db
}

/**
 * Виконує fn як одну транзакцію: або зберігається все, або нічого.
 * fn має бути синхронною: node:sqlite синхронний, і між BEGIN і COMMIT не повинно бути await,
 * інакше в транзакцію потрапили б запити інших користувачів.
 */
export function transaction<T>(fn: () => T): T {
  const database = getDb()
  database.exec('BEGIN')
  try {
    const result = fn()
    database.exec('COMMIT')
    return result
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

export function closeDb(): void {
  db?.close()
  db = null
}
