export type Movement = "skills" | "pull" | "push" | "legs" | "core" | "other";

export const MOVEMENTS: { key: Movement; title: string }[] = [
  { key: "skills", title: "Skills" },
  { key: "pull", title: "Pull" },
  { key: "push", title: "Push" },
  { key: "legs", title: "Legs" },
  { key: "core", title: "Core and carries" },
  { key: "other", title: "Other" },
];

// Read from the name, so a lift added later through the generator finds its own group.
// Order matters: "Front lever tuck row" is a skill before it is a row.
const SKILL = /muscle-?up|front lever|l-sit|handstand|hspu|planche|ring support|false-grip dead hang|top-of-pull|transition/i;
const CORE = /plank|dead ?bug|bird dog|hollow|pallof|carry|hanging leg|rollout|chop|pull through|get-up|copenhagen|rotational|shoulder taps/i;
const LEGS = /squat|lunge|step|rdl|deadlift|nordic|hip|glute|calf|heel|soleus|tibialis|dorsiflexion|pelvic|marches|jump|pogo|skates|hops|depth drop|adductor/i;
const PUSH = /push-?up|dips?\b|press/i;
const PULL = /pull|chin|row|wrist|pronation|curl/i;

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
  return "other";
}
