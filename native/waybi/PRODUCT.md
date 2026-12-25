# Waybi: product

Location sharing that feels right: private circles where each circle sees as much as you choose. How it does that is in [`docs/waybi/principles.md`](../../docs/waybi/principles.md) (simple, transparent, trustworthy). This file names the people it's for, so every change can be walked as each of them.

## Who It Is For

Waybi's people, written as personas: who they are, what they want from Waybi, what gets in their way, and the journeys they repeat (`docs/conventions/product.md` "An app names its people"). A persona is a made-up person standing for a group, so a change can be judged from their side; each one is tied to its main journeys below, the way a journey map starts from the persona it follows. Every change names the personas and journeys it touches and is walked as each of them. Level names follow the app's current words and change with them. Waybi is for adults (not for children under 13). Drafts until the owner confirms them.

### Maya, the organiser

- **Who she is.** Late 30s, works full time, keeps the household running. Comfortable with apps, but has no patience for settings.
- **Goals.** Know her partner and family got where they were going, without texting "are you home yet?". Feel calm, not watchful.
- **Needs.** Circles she sets up once (one with her partner, one with family), a map she can read at a glance, to be notified when someone gets home.
- **Frustrations.** A dot that looks current but is old; an alert that arrives hours late as if it were new; an app that drains her battery more than others.
- **In her words.** "I just want to know everyone's okay without having to ask."
- **Levels she uses.** **Every 5-15 min** with her partner, **Arrive & leave** with family.
- **Main journeys.** Start a circle and invite people; check the map; hear when someone gets home; change what a circle sees or take a break.

### Sam, the partner on the road

- **Who they are.** 30s, drives for work or commutes far, joined from Maya's invite link. Set it up once and forgets it's there.
- **Goals.** Let Maya see they're safe on the road without doing anything.
- **Needs.** Waybi working quietly in the background, a quick way to share live on a long drive, a way to step away for an evening.
- **Frustrations.** Being asked for the same permission again and again; being seen during a break; a dead battery at the end of the day.
- **In their words.** "Set it and forget it. Just don't kill my battery."
- **Levels they use.** **Live** or **Every 5-15 min**.
- **Main journeys.** Join by invite; Go Live for a drive; take a break and come back.

### Linda, the observer

- **Who she is.** 60s, Maya's mother. Wants to see that her grown children are home safe, but doesn't want to share her own location.
- **Goals.** See her family's dots and be notified when they arrive or leave, sharing nothing herself.
- **Needs.** To say up front that she's only going to watch, so Waybi skips the location ask without making her feel she did something wrong. If she later picks a level that needs her location, a clear ask then, and gentle reminders if she says no (owner, Dec 23: only someone who says they'll only watch skips the location screen).
- **Frustrations.** Being nagged to turn on location; being told something is broken because location is off; the others being told she's "not sharing" as if it were a fault.
- **In her words.** "I just want to see that they got home. I don't need to be on the map."
- **Levels she uses.** **Hidden** in every circle (to be renamed with the Live lane's level words).
- **Main journeys.** Join by invite as an observer; check the map; hear when someone gets home.

### Jordan, the light sharer

- **Who they are.** 20s, Maya's younger brother. Fine with family knowing he got home or to work, and no more.
- **Goals.** Stop the "did you get home?" texts without being tracked all day.
- **Needs.** To have family notified when he arrives at or leaves a few shared places, and nothing else about where he is.
- **Frustrations.** His dot on anyone's map; a history of where he was all day; not knowing what others can see.
- **In his words.** "Tell them I'm home. That's it."
- **Levels he uses.** **Arrive & leave**.
- **Main journeys.** Join by invite; check what others see of him.

### Main journeys and who walks them

| Journey                          | Steps                                                                                              | Personas    |
| -------------------------------- | -------------------------------------------------------------------------------------------------- | ----------- |
| Start a circle and invite people | Sign in, location and notification asks, name the circle, pick what it sees, share the invite link | Maya        |
| Join by invite                   | Open the link, sign in, the asks, join the circle, pick what it sees                               | Sam, Jordan |
| Join by invite as an observer    | Open the link, sign in, say "I'll only watch", skip the location ask, join                         | Linda       |
| Check the map                    | Open Waybi, pick a circle, read each dot and how fresh it is                                       | Maya, Linda |
| Hear when someone gets home      | A notification arrives, open it, see the person on the map                                         | Maya, Linda |
| Go Live for a drive              | Tap **Go Live**, add a note, it ends on its own                                                    | Sam         |
| Take a break and come back       | Pick a circle, take a break, tap **I'm back**                                                      | Sam, Maya   |
| Change what a circle sees        | Open the circle, tap what it sees, pick a level (a level that needs location asks for it)          | Maya, Linda |
| Check what others see of me      | **Sharing**, see each circle's level and what it shows                                             | Jordan      |
