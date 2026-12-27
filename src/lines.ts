/** Every remark, by what has just happened. */
export const LINES = {
  first: ['Loser buys the crisps.', 'Feet off the table. Not those ones.', 'No spinning. You know who you are.'],
  score: ['He’s put that in the car park.', 'Off the knee. All knee.', 'Spinning is against the rules.', 'They’ll hear about that in the snug.', 'Right through his sandwiches.'],
  concede: ['Your goalie was looking at the crisps.', 'He dived. Emotionally.', 'Your back two were having a chat.', 'Straight past eleven of you.', 'Everybody looked at somebody else.'],
  own: ['Ambitious.', 'Wrong end. Lovely finish.', 'He plays for them now.'],
  theirOwn: ['They did that by themselves.', 'So generous.', 'You didn’t touch it. Take it anyway.'],
  keeper: ['Your goalie scored. He’ll never stop.', 'From there? From THERE?'],
  theirKeeper: ['Their goalie scored that. Yours saw.', 'From the other end. Of the pub.'],
  ahead: ['Leave them some dignity.', 'They’ve started blaming the handles.'],
  behind: ['It’s only plastic.', 'There’s always dominoes.'],
  point: ['One more and they’re buying.'],
  theirPoint: ['One more and you’re buying.'],
  fourAll: ['Next one wins. No pressure.', 'Nobody breathe on it.'],
  thump: ['Who did that?', 'Oi. Fair’s fair.', 'The table’s fine. Carry on.'],
  won: ['Do a lap of the table.', 'Try not to be unbearable about it.', 'Put that on the slate.'],
  lost: ['Pass? What’s a pass?', 'The handles were sticky. Say that.', 'It’s the taking part that stings.'],
  close: ['Four. You had four.', 'So close. You could hear it.'],
} as const
export type When = keyof typeof LINES

const last = new Map<When, string>()
/** Something to say, and never the same thing twice running. */
export function remark(when: When, random: () => number = Math.random): string {
  const all: readonly string[] = LINES[when], others = all.length > 1 ? all.filter(l => l !== last.get(when)) : all, line = others[Math.floor(random() * others.length)]!
  last.set(when, line)
  return line
}
/** What to say about a goal: the oddest thing about it. `score` is yours, then theirs. */
export function aboutGoal({ by, own, from }: { by: 0 | 1; own: boolean; from: number }, [you, them]: readonly [number, number]): When {
  if (you === 4 && them === 4) return 'fourAll'
  if (own) return by ? 'own' : 'theirOwn'
  if (from === 0) return by ? 'theirKeeper' : 'keeper'
  if (by ? them === 4 : you === 4) return by ? 'theirPoint' : 'point'
  if (Math.abs(you - them) >= 3) return you > them ? 'ahead' : 'behind'
  return by ? 'concede' : 'score'
}
/** The button that starts another, which has heard it before. */
export const again = (games: number) => games >= 3 ? 'You said that an hour ago.' : 'One more game'
