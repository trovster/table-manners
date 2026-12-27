/** The six cloths. They only look different. */
export const CLOTHS = [
  { id: 'sunday', name: 'Sunday League', line: 'The goalmouths have seen things.' },
  { id: 'baize', name: 'Baize', line: 'Snooker’s loss.' },
  { id: 'picnic', name: 'Picnic', line: 'Mind the jam.' },
  { id: 'denim', name: 'Denim', line: 'Double stitched, twice.' },
  { id: 'carpet', name: 'Pub Carpet', line: 'It was like this when we got here.' },
  { id: 'leopard', name: 'Leopard', line: 'No apology.' },
] as const
export type Cloth = (typeof CLOTHS)[number]
export type ClothId = Cloth['id']
