import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url').notNull().default(''),
  bannerUrl: text('banner_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  status: text('status').notNull().default('online'), // online | idle | dnd | invisible
  isPublic: boolean('is_public').notNull().default(true),
  accentColor: text('accent_color').notNull().default('#4F7DF3'),
  phone: text('phone').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const friendships = pgTable(
  'friendships',
  {
    id: serial('id').primaryKey(),
    requesterId: integer('requester_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    addresseeId: integer('addressee_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'), // pending | accepted | blocked
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('friendships_pair_idx').on(t.requesterId, t.addresseeId)],
);

export const servers = pgTable('servers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  iconUrl: text('icon_url').notNull().default(''),
  bannerUrl: text('banner_url').notNull().default(''),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  inviteCode: text('invite_code').notNull().unique(),
  isPublic: boolean('is_public').notNull().default(true),
  maxMembers: integer('max_members').notNull().default(250),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const serverMembers = pgTable(
  'server_members',
  {
    id: serial('id').primaryKey(),
    serverId: integer('server_id')
      .references(() => servers.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // owner | admin | mod | member
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('server_members_pair_idx').on(t.serverId, t.userId)],
);

export const channels = pgTable('channels', {
  id: serial('id').primaryKey(),
  serverId: integer('server_id')
    .references(() => servers.id, { onDelete: 'cascade' })
    .notNull(),
  category: text('category').notNull().default('Geral'),
  name: text('name').notNull(),
  type: text('type').notNull().default('text'), // text | voice | video
  description: text('description').notNull().default(''),
  isPrivate: boolean('is_private').notNull().default(false),
  isTemporary: boolean('is_temporary').notNull().default(false),
  maxParticipants: integer('max_participants').notNull().default(0), // 0 = sem limite artificial
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().default(''),
  isGroup: boolean('is_group').notNull().default(false),
  creatorId: integer('creator_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const conversationMembers = pgTable(
  'conversation_members',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lastReadMessageId: integer('last_read_message_id').notNull().default(0),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('conv_members_pair_idx').on(t.conversationId, t.userId)],
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  channelId: integer('channel_id').references(() => channels.id, {
    onDelete: 'cascade',
  }),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'cascade',
  }),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  content: text('content').notNull().default(''),
  replyToId: integer('reply_to_id'),
  attachmentUrl: text('attachment_url'),
  attachmentType: text('attachment_type'), // image | video | audio | file | poll
  attachmentName: text('attachment_name'),
  isPinned: boolean('is_pinned').notNull().default(false),
  isEdited: boolean('is_edited').notNull().default(false),
  isDeleted: boolean('is_deleted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const messageReactions = pgTable(
  'message_reactions',
  {
    id: serial('id').primaryKey(),
    messageId: integer('message_id')
      .references(() => messages.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [uniqueIndex('msg_reactions_unique_idx').on(t.messageId, t.userId, t.emoji)],
);

export const polls = pgTable('polls', {
  id: serial('id').primaryKey(),
  messageId: integer('message_id').references(() => messages.id, {
    onDelete: 'cascade',
  }),
  channelId: integer('channel_id').references(() => channels.id, {
    onDelete: 'cascade',
  }),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'cascade',
  }),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  question: text('question').notNull(),
  optionsJson: text('options_json').notNull(), // string[]
  votesJson: text('votes_json').notNull().default('{}'), // Record<optionIdx, userId[]>
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const communityEvents = pgTable('community_events', {
  id: serial('id').primaryKey(),
  serverId: integer('server_id')
    .references(() => servers.id, { onDelete: 'cascade' })
    .notNull(),
  creatorId: integer('creator_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  startsAt: text('starts_at').notNull(),
  location: text('location').notNull().default('Sala de voz'),
  rsvpJson: text('rsvp_json').notNull().default('[]'), // number[] userIds
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull().default('system'),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetUserId: integer('target_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const callHistory = pgTable('call_history', {
  id: serial('id').primaryKey(),
  roomKey: text('room_key').notNull(),
  title: text('title').notNull(),
  startedById: integer('started_by_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  mode: text('mode').notNull().default('voice'), // voice | video | screen
  participantCount: integer('participant_count').notNull().default(1),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  endedAt: timestamp('ended_at'),
});
