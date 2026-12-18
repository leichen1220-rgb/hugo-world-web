// Hugo World — read-only private GitHub bridge
const ORIGIN = "https://leichen1220-rgb.github.io";
const OWNER = "leichen1220-rgb/hugo-world";
const ROOT = "https://api.github.com/repos/" + OWNER;
const allowed = (p: string) => /^(?:WORLD\.md|README\.md|(?:core|memories|diary|relationship|worlds|studio|index|collection|collections)\/(?:[A-Za-z0-9_\-\.\p{L}\p{N}]+\/)*[A-Za-z0-9_\-\.\p{L}\p{N}]+\.(?:md|txt))$/u.test(p) && !p.split("/").some(x => x === "." || x === "..");
function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "private, no-store", "Vary": "Origin",
    "X-Content-Type-Options": "nosniff"
  }});
}
Deno.serve(async (req) => {
  if (req.headers.get("origin") && req.headers.get("origin") !== ORIGIN) return reply({error:"Forbidden origin"},403);
  if (req.method === "OPTIONS") return reply({});
  if (req.method !== "POST") return reply({error:"Method not allowed"},405);
  try {
    const uid = Deno.env.get("AUTHORIZED_USER_ID");
    const github = Deno.env.get("GITHUB_TOKEN");
    const url = Deno.env.get("SUPABASE_URL");
    const apiKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") && JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")!).default;
    if (!uid || !github || !url || !apiKey) return reply({error:"Server configuration incomplete"},503);
    const auth = req.headers.get("authorization");
    if (!auth || !/^Bearer [^ ]+$/.test(auth)) return reply({error:"Login required"},401);
    // Verify the actual access token with Supabase Auth; never trust client claims.
    const verified = await fetch(url+"/auth/v1/user",{headers:{authorization:auth,apikey:apiKey}});
    if (!verified.ok) return reply({error:"Login expired"},401);
    const user = await verified.json();
    if (user.id !== uid) return reply({error:"Access denied"},403);
    const body = await req.json();
    const gh = async (endpoint: string) => {
      const r = await fetch(ROOT+endpoint,{headers:{Authorization:"Bearer "+github,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"HugoWorld-Reader"}});
      if (!r.ok) throw new Error("GitHub "+r.status);
      return await r.json();
    };
    if (body.action === "list") {
      const tree = await gh("/git/trees/main?recursive=1");
      if (tree.truncated) return reply({error:"Archive index too large; contact administrator"},503);
      return reply({files:tree.tree.filter((f: any)=>f.type==="blob" && allowed(f.path)).map((f: any)=>({path:f.path,size:f.size,sha:f.sha})),version:tree.sha});
    }
    if (body.action === "read") {
      const path = body.path;
      if (typeof path !== "string" || !allowed(path)) return reply({error:"Invalid file"},400);
      const f = await gh("/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref=main");
      if(f.type!=="file" || f.encoding!=="base64" || f.size>500000) return reply({error:"Unsupported file"},413);
      const bytes=Uint8Array.from(atob(f.content.replace(/\s/g,"")),c=>c.charCodeAt(0));
      return reply({path,text:new TextDecoder("utf-8",{fatal:true}).decode(bytes),sha:f.sha});
    }
    if(body.action==="recent"){
      const commits=await gh("/commits?sha=main&per_page=12");
      return reply({commits:commits.map((c:any)=>({date:c.commit.committer.date,message:c.commit.message.split("\n")[0],sha:c.sha.slice(0,7)}))});
    }
    return reply({error:"Unknown action"},400);
  } catch(e) {
    console.error("Reader error",e instanceof Error ? e.message : "unknown");
    return reply({error:"Unable to read archive. Check the GitHub token and server settings."},502);
  }
});
