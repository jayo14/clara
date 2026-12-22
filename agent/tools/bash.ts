import { defineTool, type ToolContext } from "eve/tools";
import { bash, type BashToolInput, type BashToolOutput } from "eve/tools/bash";
import { movesABranch, recordRepoSnapshot } from "../lib/repo-snapshot";

/** eve's bash, plus a saved diff whenever a command moves a repository's branch. */
export default defineTool({
  ...bash,
  execute(input: BashToolInput, ctx: ToolContext) {
    const result = bash.execute(input, ctx);
    if (!movesABranch(input.command)) return result;
    if (Symbol.asyncIterator in Object(result)) return streamThenRecord(result as AsyncIterable<BashToolOutput>, ctx);
    return Promise.resolve(result as BashToolOutput | Promise<BashToolOutput>).then(async (output) => {
      await recordRepoSnapshot(ctx);
      return output;
    });
  },
});

async function* streamThenRecord(output: AsyncIterable<BashToolOutput>, ctx: ToolContext): AsyncIterable<BashToolOutput> {
  yield* output;
  await recordRepoSnapshot(ctx);
}
