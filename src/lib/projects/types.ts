import type { Database } from "../../types";

export type Project = Database["public"]["Tables"]["projects"]["Row"];
export type ProjectStatus = Project["status"];
export type ProjectDraft = Pick<
  Project,
  "name" | "description" | "status" | "target_date" | "color"
>;
