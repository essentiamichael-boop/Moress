export const blankState = () => ({
  user: null,
  profile: null,
  settings: null,
  conversations: [],
  loaded: false,
  listError: "",
  search: "",
  tab: "chats",
  openId: "",
  messages: {},
  hasMore: {},
  drafts: {},
  channel: null,
  requests: [],
  ticks: {},
  phone: ""
});
export let state = blankState();
export const resetState = () => { state = blankState(); };

export function errorText(error, fallback = "Something went wrong. Try again.") {
  if (error?.code === "PGRST202" || error?.code === "42883") return "This isn’t set up on the server yet.";
  return error?.message || fallback;
}
