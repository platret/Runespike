const QUEUE_NAME: Record<number, string> = {
  400: "Normal draft",
  420: "Ranked Solo/Duo",
  430: "Normal blind",
  440: "Ranked Flex",
  480: "Swiftplay",
  490: "Quickplay",
  700: "Clash",
};

const QUEUE_SHORT: Record<number, string> = { 400: "Draft", 420: "Solo/Duo", 430: "Blind", 440: "Flex" };

export const queueShort = (id?: number): string | undefined => (id ? QUEUE_SHORT[id] ?? QUEUE_NAME[id] : undefined);
export const queueName = (id?: number): string | undefined => (id ? QUEUE_NAME[id] : undefined);
