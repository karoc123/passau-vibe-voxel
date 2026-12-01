/** how an enemy kind is drawn: its name (the page's word for it), its outfit (colours as #rrggbb; cap: the cap's colour or none), its size against a
 * grown-up's, how it walks (a soldier upright, a shamble with its arms reaching out, a sprint bent forward) and the
 * colour it glows in while it warns (none: its arms drawn back alone); crowd: one of many, drawn instanced, else a
 * figure of its own (one holding a gun) */
export interface EnemyLook {
  name: string;
  shirt: string;
  trousers: string;
  hair: string;
  skin: string;
  cap: string | null;
  scale: number;
  gait: 'soldier' | 'shamble' | 'sprint';
  glow?: string;
  crowd: boolean;
}

/** a zombie's look: rotten skin, a worn outfit */
export const zombieLook = (o: Partial<EnemyLook> & { name: string }): EnemyLook => ({
  shirt: '#4a5244', trousers: '#2e3330', hair: '#1f1d1a', skin: '#7c9668', cap: null, scale: 1, gait: 'shamble', crowd: true, ...o,
});
