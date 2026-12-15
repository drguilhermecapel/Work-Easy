import { type useAction } from '../safety/state';

/** Runs a confirmed action and tells the question whether it may close. */
export async function confirmed(
  action: ReturnType<typeof useAction>,
  intent: string,
  work: (key: string) => Promise<string>,
): Promise<boolean> {
  let done = false;
  await action.run(intent, async (key) => {
    const notice = await work(key);
    done = true;
    return notice;
  });
  return done;
}
