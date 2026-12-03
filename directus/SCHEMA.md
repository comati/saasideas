# Directus data model

Everything here is done once, in the admin UI, in roughly 10 minutes. After that,
Astro and the AI agent both work against the same schema.

> **Field names are camelCase on purpose.** `buildDays`, not `build_days`.
> This makes the Directus entry shape *identical* to the MDX frontmatter, so
> switching `USE_DIRECTUS` between `false` and `true` changes nothing in the
> application code. Do not "fix" the naming.

---

## 1. Create the collections

**Settings → Data Model → Create Collection → “Create Collection”**

Create two collections. Leave the primary key as the default integer and accept
the optional system fields — `date_updated` is what enables incremental builds.

| Collection | Primary key |
| --- | --- |
| `verticals` | default (integer) |
| `ideas` | default (integer) |

---

## 2. `verticals` fields

Add these in the collection's **Create Field** panel, in this order.

| Field | Type | Interface | Notes |
| --- | --- | --- | --- |
| `slug` | String | Input | **Unique.** Used as the URL: `/verticals/accounting/` |
| `name` | String | Input | Display name |
| `description` | Text | Multiline | One sentence, used in meta description |
| `size` | String | Input | Optional. “~1.2M practices in the EU and US” |
| `promise` | Text | Multiline | Optional hero line on the hub page |
| `body` | Text | Markdown | Long-form content for the vertical hub |

Set `slug` to **unique**: field settings → *Schema* → enable *Unique*.

---

## 3. `ideas` fields

| Field | Type | Interface | Notes |
| --- | --- | --- | --- |
| `slug` | String | Input | **Unique.** URL segment: `/ideas/my-idea/` |
| `title` | String | Input | Max ~90 chars |
| `vertical` | String | Input | Must equal a `verticals.slug` |
| `problem` | Text | Multiline | One sentence, max ~280 chars |
| `icp` | String | Input | “Solo accountant, 30–80 clients” |
| `status` | String | Dropdown | Choices: `draft`, `reviewed`, `published`. Default `draft` |
| `premium` | Boolean | Toggle | Default **on** |
| `scores` | JSON | Input (code, JSON) | See shape below |
| `evidence` | JSON | Input (code, JSON) | See shape below |
| `competitors` | JSON | Input (code, JSON) | See shape below |
| `buildDays` | Integer | Input | Positive number of days |
| `priceBand` | JSON | Input (code, JSON) | `[29, 79]` — $/month |
| `gtm` | JSON | Input (code, JSON) | Array of channel strings |
| `verifiedBy` | String | Input | Who checked the evidence |
| `verifiedAt` | Timestamp | Datetime | When it was checked |
| `publishedAt` | Timestamp | Datetime | Drives ordering and RSS |
| `body` | Text | Markdown | The long-form dossier |

> `status` must be a plain **String + Dropdown** field, not the system
> `status` field that Directus sometimes suggests — the system one has a
> different shape and will fail validation.

### JSON field shapes

Copy-paste these into the JSON fields when creating a test item.

**`scores`** — every value is an integer 1–5:

```json
{ "pain": 5, "frequency": 5, "wtp": 4, "competition": 3, "timing": 4 }
```

**`evidence`** — at least one item, `source` must be a full URL:

```json
[
  {
    "source": "https://www.reddit.com/r/Accounting/",
    "quote": "I keep the deadlines in a spreadsheet that I rebuild every January.",
    "date": "2026-09-14"
  }
]
```

**`competitors`**:

```json
[
  { "name": "Karbon", "price": "$75+/user/mo", "gap": "Built for firms of 10+." }
]
```

**`priceBand`** — exactly two numbers:

```json
[29, 79]
```

**`gtm`**:

```json
["Accountant communities", "SEO on deadline calendars"]
```

---

## 4. Access policies

**Settings → Access Policies.**

### Policy `Build` — read-only, for Astro

| Collection | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| `ideas` | ✅ | — | — | — |
| `verticals` | ✅ | — | — | — |
| `directus_files` | ✅ | — | — | — |

Create a user `Build Bot`, open it, **Token → generate**, save.
That token becomes `DIRECTUS_TOKEN` in the server `.env`.

### Policy `MCP Editor` — for the AI agent

| Collection | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| `ideas` | ✅ | ✅ | ✅ | — |
| `verticals` | ✅ | ✅ | ✅ | — |
| everything else | ✅ | — | — | — |

Now the important part. On **both** the create and the update permission for
`ideas`, open **Item Validation** and set:

```json
{ "status": { "_eq": "draft" } }
```

This is the guardrail from the strategy discussion, enforced by the database
instead of by discipline: **the AI agent physically cannot publish.** It can
only write drafts. A human moves the item to `published`.

Create a user `AI Editor`, generate a static token, and use it for MCP.

Finally: **Settings → AI → Model Context Protocol** → enable the MCP server,
and leave **Allow Deletes** off.

> Side effect worth knowing: because validation applies to the resulting item,
> the AI cannot edit an item that is already `published`. That is intentional —
> unpublish first if you want the agent to touch it.

---

## 5. Astro build token vs. MCP token

Three separate credentials, three separate blast radii:

| Token | Used by | Permissions |
| --- | --- | --- |
| `DIRECTUS_TOKEN` (Build) | `pnpm build` | read only |
| MCP static token (MCP Editor) | Claude / Cursor | drafts only |
| Admin login | you, in the browser | everything |

Never reuse the admin password or the build token for MCP.

---

## 6. Deploy flow

**Settings → Flows → Create Flow**

- **Trigger:** Event Hook
  - Scope: `items.update` *and* `items.create`, collection `ideas`
  - Do **not** add a status condition — `build.sh` debounces with `flock` anyway,
    and a missing condition is one less thing to debug.
- **Operation:** Webhook
  - Method: `POST`
  - URL: `http://host.docker.internal:9999/deploy`
  - Headers: `x-deploy-secret` = the value of `DEPLOY_SECRET`
  - Body: `{}`

The webhook answers `202` immediately and starts the build in the background,
so the Flow never times out.

Repeat for `verticals` if you want vertical edits to trigger a rebuild too.
