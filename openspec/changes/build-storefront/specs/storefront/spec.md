## Purpose

Let guests browse available products and submit inventory-backed orders after paying externally through Venmo.

## ADDED Requirements

### Requirement: Guest product catalog and cart
The system SHALL display product names, IDs, prices, available quantities, images and videos without requiring sign-in. It SHALL show "Order soon, only {number} items left" when available stock is between one and four, show sold out for zero, and prevent purchasing sold-out products.

#### Scenario: Low-stock boundary
- **WHEN** a product has four items available
- **THEN** the catalog displays "Order soon, only 4 items left"

#### Scenario: Normal stock boundary
- **WHEN** a product has five items available
- **THEN** the catalog does not display the low-stock message

### Requirement: External Venmo checkout
The system SHALL collect customer name, email, phone, optional address, and fulfillment choice, charge zero for in-person delivery or 600 US cents for shipping, calculate totals on the server, and show configured Venmo details and a payment reference before accepting "I sent payment". It SHALL state that customer attestation is not payment confirmation.

#### Scenario: Shipping without address
- **WHEN** a guest selects shipping and leaves the address blank
- **THEN** checkout accepts the optional address and includes a $6 shipping charge

#### Scenario: Venmo is unconfigured
- **WHEN** no Venmo handle is configured
- **THEN** checkout is unavailable and explicitly explains the configuration issue

### Requirement: Atomic pending orders
The system SHALL reserve stock atomically on submission, reject insufficient stock without partial changes, save immutable line-item prices, and deduplicate retries with the same checkout reference. An altered cart with an already used reference SHALL be rejected.

#### Scenario: Competing orders
- **WHEN** two guests order the final item
- **THEN** only one order succeeds and inventory never becomes negative

#### Scenario: Retried submission
- **WHEN** the same order is submitted twice using the same reference
- **THEN** exactly one reservation, order, and notification is created

#### Scenario: Price changed before submission
- **WHEN** a product's current price would change the total shown in the customer's payment instructions
- **THEN** submission is rejected without reserving stock and explains that the customer must contact the shop if payment was already sent

### Requirement: Durable admin notification
The system SHALL persist an admin email notification with each order, deliver it using configured SMTP, and retain failed notifications for retry with visible delivery state. Development email capture SHALL be clearly distinguished from real email delivery.

#### Scenario: SMTP outage
- **WHEN** email delivery fails after an order is committed
- **THEN** the order remains pending, notification failure is logged and visible to admin, and delivery can be retried
