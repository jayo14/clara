export const TASKS_CHANGED = "clara:tasks";

/** Tells the sidebar to read its tasks again, without a page refresh that would cut a live chat. */
export const tasksChanged = () => {
  window.dispatchEvent(new Event(TASKS_CHANGED));
};
