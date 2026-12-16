export type Profile = {
  id: string;
  username: string;
  display_name: string;
  avatar_path: string | null;
  bio: string | null;
  city: string | null;
  birth_year: number | null;
  push_enabled: boolean;
  created_at: string;
};

export type ProfileLite = Pick<Profile, 'id' | 'username' | 'display_name' | 'avatar_path'>;

export type PostMedia = {
  id: string;
  storage_path: string;
  width: number | null;
  height: number | null;
  position: number;
};

export type Post = {
  id: string;
  author: string;
  body: string;
  location_name: string | null;
  audience: 'friends' | 'close';
  created_at: string;
  edited_at: string | null;
  author_profile: ProfileLite;
  post_media: PostMedia[];
  reactions: { user_id: string; profiles: { display_name: string } | null }[];
  comments: { count: number }[];
};

export type Comment = {
  id: string;
  post_id: string;
  author: string;
  parent_id: string | null;
  body: string;
  created_at: string;
  deleted_at: string | null;
  author_profile: ProfileLite;
};

export type NotificationRow = {
  id: string;
  type: 'friend_request' | 'friend_accepted' | 'comment' | 'reply' | 'reaction';
  post_id: string | null;
  read_at: string | null;
  created_at: string;
  actor_profile: ProfileLite | null;
};

export type FriendRequest = {
  id: string;
  from_user: string;
  to_user: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
};
