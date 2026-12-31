export type UserStatus = 'online' | 'idle' | 'dnd' | 'invisible';
export type ChannelType = 'text' | 'voice' | 'video';
export type ServerRole = 'owner' | 'admin' | 'mod' | 'member';
export type NavTab =
  | 'home'
  | 'messages'
  | 'servers'
  | 'calls'
  | 'friends'
  | 'notifications'
  | 'profile'
  | 'settings';

export interface NexusUser {
  id: number;
  uid?: string;
  email?: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bannerUrl: string;
  bio: string;
  status: UserStatus;
  isPublic: boolean;
  accentColor: string;
  phone?: string;
  online?: boolean;
  createdAt?: string;
}

export interface NexusFriendship {
  id: number;
  status: 'pending' | 'accepted' | 'blocked';
  direction: 'incoming' | 'outgoing';
  friend: NexusUser;
  createdAt: string;
}

export interface NexusServer {
  id: number;
  name: string;
  description: string;
  iconUrl: string;
  bannerUrl: string;
  ownerId: number;
  inviteCode: string;
  isPublic: boolean;
  maxMembers: number;
  memberCount: number;
  role: ServerRole;
  createdAt: string;
}

export interface NexusChannel {
  id: number;
  serverId: number;
  category: string;
  name: string;
  type: ChannelType;
  description: string;
  isPrivate: boolean;
  isTemporary: boolean;
  maxParticipants: number;
  position: number;
}

export interface NexusServerMember {
  id: number;
  role: ServerRole;
  joinedAt: string;
  user: NexusUser;
}

export interface NexusConversation {
  id: number;
  name: string;
  isGroup: boolean;
  members: NexusUser[];
  lastMessage?: {
    id: number;
    content: string;
    attachmentType?: string | null;
    authorName: string;
    createdAt: string;
  } | null;
  lastReadMessageId?: number;
  createdAt: string;
}

export interface NexusReaction {
  emoji: string;
  count: number;
  userIds: number[];
}

export interface NexusPoll {
  id: number;
  question: string;
  options: string[];
  votes: Record<string, number[]>;
}

export interface NexusMessage {
  id: number;
  channelId: number | null;
  conversationId: number | null;
  authorId: number;
  author: Pick<NexusUser, 'id' | 'username' | 'displayName' | 'avatarUrl' | 'status' | 'accentColor'>;
  content: string;
  replyToId: number | null;
  replyPreview?: { id: number; authorName: string; content: string } | null;
  attachmentUrl: string | null;
  attachmentType: string | null;
  attachmentName: string | null;
  poll?: NexusPoll | null;
  isPinned: boolean;
  isEdited: boolean;
  isDeleted: boolean;
  reactions: NexusReaction[];
  readByIds?: number[];
  createdAt: string;
  updatedAt: string;
}

export interface NexusEvent {
  id: number;
  serverId: number;
  creatorId: number;
  creatorName: string;
  title: string;
  description: string;
  startsAt: string;
  location: string;
  rsvpUserIds: number[];
}

export interface NexusNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface CallParticipant {
  userId: number;
  displayName: string;
  username: string;
  avatarUrl: string;
  accentColor: string;
  micOn: boolean;
  camOn: boolean;
  screenOn: boolean;
  speaking: boolean;
}

export interface ActiveCallRoom {
  roomKey: string;
  title: string;
  mode: 'voice' | 'video' | 'screen';
  participants: CallParticipant[];
  startedAt: string;
}

export interface CallHistoryEntry {
  id: number;
  roomKey: string;
  title: string;
  mode: 'voice' | 'video' | 'screen';
  participantCount: number;
  startedAt: string;
  endedAt: string | null;
  startedByName: string;
}

export interface RtcSettings {
  audioInputId: string;
  audioOutputId: string;
  videoInputId: string;
  screenResolution: '720p' | '1080p' | '1440p';
  screenFps: 15 | 30 | 60;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  dataSaver: boolean;
  lowLatency: boolean;
}
