# Build 3 architecture

## Application layers

```mermaid
flowchart TD
    Client[Browser or HTTP client] --> Routes[HTTP routes]
    Routes --> Services[Services]
    Services --> Rules[Domain rules]
    Services --> Repositories[Repositories]
    Repositories --> Data[(Data)]
```

- **Routes** translate HTTP requests and responses and delegate application work to services, leaving booking and persistence decisions to those layers.
- **Services** coordinate use cases by calling domain rules and repositories, leaving HTTP formatting and storage details to their respective layers.
- **Domain rules** decide whether operations such as booking transitions are valid, independently of HTTP and storage.
- **Repositories** read and write records for services without deciding booking policy or calling services back.
- **Data** holds records and relationships without depending on any application layer.

In Build 3, the HTTP layer handles `/health`, reads files from `public/`, and returns consistent JSON errors. The booking state machine runs as a domain rule with its own tests. The diagram shows where services and repositories fit when booking routes are added in Build 4. The existing Build 1 demo still uses its in-memory store directly.

## Data model

Build 5 wires the server to a SQLite repository through the same service interface. The repository holds parameterized statements and transactions. The services continue to apply ownership and booking-transition rules. See [the Build 5 criteria and schema notes](build-5.md) for capacity and persistence behavior.

Build 7 adds salted password hashes, account roles, and session records linked to users. HTTP guards verify signed bearer tokens and check roles before protected service calls. Services retain responsibility for event and booking ownership.

Build 8 adds booking deadlines, cancellation reasons, refund totals, and a FIFO waitlist in SQLite. The tier's sold counter includes pending bookings, paid bookings, and active offers. Status compare-and-set, seat release, and creation of the next offer share a transaction. Accepting an offer replaces its hold with a pending booking in the same transaction. The mock refund is synchronous and the refund amount is recorded on the booking row.

Build 9 stores event-to-staff assignments and the check-in timestamp. A signed ticket carries only a reference and issue time. The repository admits it with a single update conditional on a paid booking, matching event, and staff assignment.

```mermaid
erDiagram
    USER ||--o{ EVENT : organizes
    USER ||--o{ BOOKING : makes
    EVENT ||--o{ TICKET_TIER : offers
    TICKET_TIER ||--o{ BOOKING : receives
```

Each event has one organizer and can offer several tiers. A booking belongs to one attendee and one tier. This is a logical model for the capstone. The server skeleton requires no database.

## Booking life cycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> paid
    pending --> cancelled
    paid --> checked_in
    paid --> refunded
    paid --> cancelled
```

| Current status | Allowed next statuses |
| --- | --- |
| `pending` | `paid`, `cancelled` |
| `paid` | `checked_in`, `refunded`, `cancelled` |
| `cancelled`, `refunded`, `checked_in` | None. These are final states. |

The state machine checks whether a move is allowed. It does not change a booking, charge a card, calculate a refund, release seats, manage expiry, or scan a ticket. An illegal move, including paying a cancelled booking, raises `INVALID_TRANSITION` when checked with `assertTransition`.
