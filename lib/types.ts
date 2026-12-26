export type Media = { id: string; url: string; type: 'image' | 'video'; mime?: string; demo?: boolean };
export type Question = { id: string; text: string; multiple: boolean; allow_text: boolean; options: { id: string; label: string }[] };
export type Pending = { id: string; kind: 'approval' | 'clarification'; prompt: string; questions?: Question[]; accepted_answers?: ('approve' | 'reject')[] };
export type Snapshot = {
  id: string; token: string; conversation: string; status: string; phase: string;
  text: string; media: Media[]; pending: Pending[]; activities: { label: string; status: string }[];
  error?: string; cost?: number | null;
};
export type Message = {
  id: string; role: 'user' | 'assistant'; text: string; attachments?: string[];
  snapshot?: Snapshot; loading?: boolean; error?: string; requestId?: string;
};
export type Conversation = { id: string; title: string; updated: number; messages: Message[]; mode: 'demo' | 'live' };
export const samples = [
  { id: 'product', title: 'A fresh perspective', category: 'Product photography', image: '/samples/skincare.jpg', prompt: 'Create a premium skincare campaign. Amber glass bottles, soft afternoon light, warm earthy tones, and a clean editorial composition.' },
  { id: 'landscape', title: 'Somewhere beyond', category: 'Cinematic landscapes', image: '/samples/mountains.jpg', prompt: 'Create a cinematic photograph of dramatic alpine peaks, moody clouds, soft light, and a sense of quiet adventure.' },
  { id: 'nature', title: 'Into the quiet', category: 'Atmospheric worlds', image: '/samples/forest.jpg', prompt: 'Create a dreamy forest scene with sunlight streaming through ancient trees, lush ferns, and an atmospheric emerald palette.' },
  { id: 'space', title: 'Room to imagine', category: 'Interiors & spaces', image: '/samples/architecture.jpg', prompt: 'Create an editorial interior photograph of a sculptural living space, warm minimalism, considered geometry, and natural light.' },
];
