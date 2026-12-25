import {sqliteTable,text,integer} from 'drizzle-orm/sqlite-core'
export const owner=sqliteTable('owner',{id:integer('id').primaryKey(),uid:text('uid')})
export const papers=sqliteTable('papers',{id:text('id').primaryKey(),data:text('data'),live:integer('live')})
export const attempts=sqliteTable('attempts',{id:text('id').primaryKey(),pid:text('pid'),uid:text('uid'),name:text('name'),end:integer('end'),answers:text('answers'),score:integer('score')})
export const practice=sqliteTable('practice',{
 id:text('id').primaryKey(),pid:text('pid').notNull(),uid:text('uid').notNull(),
 end:integer('end').notNull(),answers:text('answers').notNull(),score:integer('score')
})
export const arenaSettings=sqliteTable('arena_settings',{id:text('id').primaryKey(),value:text('value').notNull()})
export const rooms=sqliteTable('rooms',{code:text('code').primaryKey(),pid:text('pid').notNull(),host:text('host').notNull(),guest:text('guest'),items:text('items').notNull(),deadline:integer('deadline'),first:text('first'),second:text('second')})
