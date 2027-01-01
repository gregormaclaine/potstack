# Poker Tracker

A personal record of poker sessions: who played, what each person won or lost, and how results break down over time and across the people played with.

## Language

### Sessions

**Session**:
One sitting of poker on a given date, with the user's own result and the **Players** they played against.
_Avoid_: Game, night

**Owned Session**:
A **Session** the user recorded themselves.

**Shared Session**:
A **Session** recorded by another user that the user accepted an invite to, appearing in their own list with their own result. It outlives the **Player Link** it came through: once that link is deleted it carries on with no link.
_Avoid_: Accepted session, invited session

**Notes**:
The free text the user sees on a **Session**. On a **Shared Session** this is the user's own local notes if they wrote any, otherwise the recorder's.

**Event**:
A named date range, such as a trip or festival, that collects the **Sessions** falling inside it, **Owned** and **Shared** alike.

### People

**Player**:
A person the user plays against, kept in the user's own private list. A **Player** is not a user account, and the user is never one of their own **Players**.
_Avoid_: Opponent, participant

**Player Group**:
A named, coloured label the user puts on **Players**. A **Player** has at most one.
_Avoid_: Group (unqualified), circle, table

**Predominant Group**:
A **Player Group** that accounts for at least half of the grouped **Players** in a **Session**. A **Session** has at most two, and this is what it means for a **Session** to be "in" a **Player Group**.
_Avoid_: Session group

**Ungrouped**:
The state of a **Player** with no **Player Group**, and of a **Session** in which more than half of the **Players** have none.

### Linking and sharing

**Player Link**:
A connection between one of the user's **Players** and another user's account, requested by one side and accepted by the other. Once accepted it runs both ways: each user has a **Player** standing for the other.
_Avoid_: Friend, connection, linked account

**Session Invite**:
An offer of one **Owned Session** to the user behind a **Player Link**, which they accept or decline. Accepting it gives them a **Shared Session**.
_Avoid_: Share (as a noun), request

**Share**:
To send a **Session Invite**.
_Avoid_: Send, invite (as a verb)

**Backfill Share**:
To **Share**, in one go, every existing **Owned Session** in which a linked **Player** has a recorded result and which was never Shared with them. The recipient receives it as a single thing and answers it once, accepting all of its **Sessions**, some of them, or none; the ones they do not accept are declined.
_Avoid_: Bulk share, share all, sync

**Player Equivalence**:
A record that one user's **Player** and another user's **Player** are the same **Person**, made when a user **Matches** them. It changes only what that user sees: the other user still Matches for themselves.
_Avoid_: Mapping, alias

**Match**:
To say which of the user's own **Players** is the same **Person** as a **Player** in **Shared Sessions** from one **Player Link**, creating a **Player Equivalence**. Several Players of the other user can be Matched to one of the user's own, but not two who **Attended** the same **Session**.
_Avoid_: Map, link (that is a **Player Link**)

### People across users

**Person**:
The real individual that one or more **Players** stand for, across every user's list. A user is a **Person** with an account. Two **Players** are the same Person only through an accepted **Player Link** or a **Player Equivalence**, never because their names match.
_Avoid_: Identity, real player, merged player

**Attend**:
To be at a **Session**, as its recorder or as one of its **Players**. Two **People** have played together when they Attended the same Session, whoever recorded it.
_Avoid_: Play in, join, participate

**Playing Cluster**:
A set of **People** who **Attend** **Sessions** together more than they do with anyone else.
_Avoid_: Group (that is a **Player Group**), circle, community, table

### Notifications

**Notification**:
A persisted record in a user's feed telling them that something happened to a link or a **Shared Session**. The feed is the complete history.
_Avoid_: Alert, message, invite (an invite is one thing a Notification can be about)

**Unread**:
A **Notification** the user has not yet seen in their feed. Opening the feed makes every Notification read, whether or not the user acted on it.
_Avoid_: Pending (a pending invite or link request can already be read)

**Push**:
A delivery of one **Notification** to a **Push Device** outside the app. A Notification is pushed only to a user who did not cause it, and a Push never exists without the Notification it delivers.
_Avoid_: Push notification (as a separate kind of notification), alert

**Push Device**:
One browser or **Installed App** on which a user has turned **Push** on. A user can have several, and each is switched on and off on its own.
_Avoid_: Subscription, registered phone

**Installed App**:
The app added to a phone's home screen and running standalone, without browser chrome. On iPhone, only an Installed App can be a **Push Device**.
_Avoid_: Downloaded webapp, PWA, mobile app
