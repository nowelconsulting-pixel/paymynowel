<!-- Modifié par NOWEL RH, 2026-12-01 (voir CHANGELOG-NOWEL-RH.md). -->
# Approval and sending

## Nothing sends without you

**Every outgoing email waits for a person's approval.** There is no other mode (NOWEL RH).

**Check what a draft claims before you approve it.** An email that says "I found no online booking on your site" rests on an automated read of one page, and a booking widget that loads late, or sits on another page, makes that wrong. Opening the site takes half a minute, and a wrong claim is a bad first impression. If you use Sellbird from Claude Code, ask it to review the drafts: it opens each site in a real browser, checks every claim about it, and tells you which hold, which are false and which are doubtful. It never approves or rejects for you. `writer.site_facts: false` (see [configuration](configuration.md)) keeps those findings away from the Writer altogether.

The dashboard's Outbox is a decisions desk: one email fills the pane, the rest wait in a rail, and you work the queue with `A` approve, `R` reject, `J`/`K` to move. That shape is deliberate — a wall of stacked drafts invites a single approve-all reflex, which is exactly the review the approval ladder exists to force.

```bash
sellbird outbox                 # review from the terminal
sellbird outbox --approve ID     # approve one email (NOWEL RH : « tout approuver » retiré)
sellbird sending pause          # kill switch, stops everything mid-flight
sellbird retry-writes           # retry prospects the Writer gave up on after 3 unusable drafts
```

Before anything leaves, a **deterministic pre-send gate** — no model involved — rejects: unrendered merge tags, banned phrases, emails over the length cap, too many links, HTML bodies, non-deliverable addresses, and any mismatch between the recipient and the database record.

Optionally, the same step can ask [Precleared](https://precleared.dev) whether cold email to each new address is allowed before the first one goes out. See [Legal and deliverability](deliverability.md#legal-and-deliverability).

**Office hours in the recipient's time zone.** Set `channels.email.send_window` and cold email goes out only between `start` and `end` (08:00 to 17:00 on weekdays by default) in each recipient's own time zone, so one campaign can reach New York and Oslo and land in office hours in both. Sellbird works the zone out once, from the company's location (a US state, a Canadian province, an Australian state, a country with one time zone or its main one, plus the coordinates discovery already cached for that place), from the country Precleared finds when that check is on, or from `prospect_country`. A code that's a state and a country too ("Mumbai, IN") is settled by those; with nothing else a US state code reads as the state, so write the country out when you can. Guesses like that, and a country's main zone, are re-checked rather than stored. Anyone it can't place gets the window in `usage.quiet_hours.timezone`. Follow-ups keep their delay and move into the window, an email approved after hours waits for the next one, and replies are never held by the window. `weekdays_only` means Monday to Friday everywhere. Quiet hours still pause prospecting, writing and replies, but wake for cold email that can go now in its recipient's window: the heartbeat reads replies first, then sends it (and queues any draft campaign, which sends nothing). Gmail, Microsoft and SMTP only.

**A logo under every email.** Plain text usually lands better for cold email, since images and HTML can push a new mailbox toward spam, so warm up first and test placement after adding one. Email goes out as plain text unless you set `channels.email.signature.logo` to a PNG, JPEG or GIF of at most 100 KB (a path relative to the Sellbird folder, or absolute). Then every email, cold or reply, goes out as HTML with the logo underneath, embedded in the message itself so it shows without the recipient allowing remote images. Gmail and SMTP also include the same plain text. The words don't change: the HTML is Sellbird's text, escaped, with its paragraphs and line breaks kept and web addresses made clickable. `width` sets the logo's display width (120 pixels by default), `alt` its text for mail with images off (your `persona.company` by default), `link` an optional web address it opens, and `direction: rtl` lays a Hebrew or Arabic email out right to left. If the file goes missing or stops being a usable image, approved email waits in the Outbox rather than going out without the logo, and the log says why. Gmail, Microsoft and SMTP only.

```yaml
channels:
  email:
    signature:
      logo: "data/assets/logo.png"
      width: 120
      link: "https://yourdomain.example"
```

### Approval only (NOWEL RH)

Sellbird's autopilot is removed from the code (NOWEL RH, phase 4; see
`docs/decisions/2026-12-01-controle-humain.md` at the root of the repository).
There is one sending mode: every email, first email, follow-up or reply, waits
in the Outbox until a person approves it, one at a time. The approval records
who approved it and when; an email without that record is never sent.

At send time, after the checks above, the sender also refuses an email:

- with no recorded human approval (it goes back to the Outbox);
- a cold email whose outgoing text lacks the information line
  (`compliance.opt_out_line`);
- to an address or domain on the opposition list;
- to an excluded account (customer, refusal, competitor);
- to an account whose declared collective agreement (IDCC) isn't verified.

Every refusal is written to the action log (`envoi_bloque`) with its reason.
