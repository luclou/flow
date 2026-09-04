export interface User {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  createdAt: number;
}

export interface List {
  id: string;
  name: string;
  ownerId: string;
  workspaceId: string;
  viewType: "list" | "kanban";
  createdAt: number;
  /**
   * Client-side (zero-knowledge) encryption for this workspace's task
   * title/description. Set only at creation — the server never sees the
   * passphrase, only a random salt and a verification blob it cannot invert.
   * See src/lib/crypto.ts.
   */
  encrypted?: boolean;
  encSalt?: string | null;
  encCheck?: string | null;
}

export interface Section {
  id: string;
  name: string;
  listId: string;
  ownerId: string;
  order: number;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  ownerId: string;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  ownerId: string;
  createdAt: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: "pending" | "doing" | "done";
  priority: number; // 1 to 4 (1 is highest)
  listId: string;
  sectionId: string | null; // null means inbox or unsectioned
  ownerId: string;
  dueDate: number | null;
  order: number;
  createdAt: number;
  updatedAt: number;
  labels: string[]; // Label IDs
  parentId: string | null;
  assigneeId?: string | null;
  requesterId?: string | null;
  /** Free text: an email subject or a link back to where the task came from. */
  reference?: string | null;
}

