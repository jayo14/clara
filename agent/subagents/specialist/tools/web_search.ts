import { webSearch } from "eve/tools/web_search";

// Model-native search with cited results; Parallel for models without it.
export default webSearch({ provider: "native", fallback: "parallel" });
