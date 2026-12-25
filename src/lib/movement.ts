export type Movement = "skills" | "pull" | "push" | "legs" | "core" | "other";

/** `tag` is the short form, for a lift listed outside its own group. */
export const MOVEMENTS: { key: Exclude<Movement, "other">; title: string; tag: string }[] = [
  { key: "skills", title: "Skills", tag: "Skill" },
  { key: "pull", title: "Pull", tag: "Pull" },
  { key: "push", title: "Push", tag: "Push" },
  { key: "legs", title: "Legs", tag: "Legs" },
  { key: "core", title: "Core and carries", tag: "Core" },
];

// Read from the name, so a lift added later through the generator finds its own group.
// Order matters: "Front lever tuck row" is a skill before it is a row.
const SKILL = /muscle-?up|(front|back) lever|l-?\s?sit|skin the cat|handstand|hspu|planche|ring support|false-grip dead hang|top-of-pull|transition/i;
const CORE = /plank|dead ?bug|bird dog|hollow|pallof|carry|hanging leg|rollout|chop|pull through|get-up|copenhagen|rotational|shoulder taps|ql |sit-?up|crunch|ab wheel|v-up/i;
const LEGS = /squat|lunge|step|rdl|deadlift|nordic|hip|glute|calf|heel|soleus|tibialis|dorsiflexion|pelvic|marches|jump|pogo|skates|hops|depth drop|adductor|weight shift|toe walk|good morning|pigeon|butterfly|stretch|wall sit|bound|leg /i;
const PUSH = /push-?up|dips?\b|press|serratus|wall slide|tricep|fly|raise|support hold/i;
const PULL = /pull|chin|row|wrist|pronation|curl|hang|scap|shrug|climb|external rotation|cuff|grip/i;

/** The movement a lift belongs to, however it was loaded. The region tag settles legs and core. */
export function movementOf(name: string, region: string | null): Movement {
  if (SKILL.test(name)) return "skills";
  if (region === "L") return "legs";
  if (region === "core") return "core";
  if (region !== "U") {
    if (CORE.test(name)) return "core";
    if (LEGS.test(name)) return "legs";
  }
  if (PUSH.test(name)) return "push";
  if (PULL.test(name)) return "pull";
  // Tagged for upper days but not an upper lift, such as a warm-up drill.
  if (CORE.test(name)) return "core";
  if (LEGS.test(name)) return "legs";
  return "other";
}
