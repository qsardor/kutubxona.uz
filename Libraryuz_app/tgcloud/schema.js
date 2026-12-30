import { table, integer, text, boolean, json, index, sql } from 'sdk/db';

export const users = table('users', {
  tgId:         integer('tg_id').primaryKey(),
  username:     text('username'),
  firstName:    text('first_name'),
  prefSource:   text('pref_source').default('all').notNull(),
  lastQuery:    text('last_query'),
  queriesCount: integer('queries_count').default(0).notNull(),
  firstSeen:    integer('first_seen', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
  lastSeen:     integer('last_seen', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
}, (t) => ({
  lastSeenIdx: index('idx_users_last_seen').on(t.lastSeen),
}));

export const logs = table('logs', {
  id:                integer('id').primaryKey({ autoIncrement: true }),
  type:              text('type').notNull(),
  level:             text('level').default('info').notNull(),
  userId:            integer('user_id').notNull(),
  username:          text('username'),
  query:             text('query'),
  source:            text('source'),
  page:              integer('page'),
  resultsCount:      integer('results_count'),
  durationMs:        integer('duration_ms'),
  providerLatencies: json('provider_latencies'),
  cacheHit:          boolean('cache_hit').default(false),
  fileTitle:         text('file_title'),
  detail:            text('detail'),
  error:             text('error'),
  createdAt:         integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
}, (t) => ({
  createdIdx: index('idx_logs_created').on(t.createdAt),
  typeIdx:    index('idx_logs_type').on(t.type),
}));

export const queryStats = table('query_stats', {
  query:        text('query').primaryKey(),
  count:        integer('count').default(1).notNull(),
  lastSearched: integer('last_searched', { mode: 'timestamp' }).default(sql`(unixepoch())`).notNull(),
}, (t) => ({
  countIdx: index('idx_query_stats_count').on(t.count),
}));
