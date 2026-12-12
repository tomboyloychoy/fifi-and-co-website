## Purpose

Allow only authenticated administrators to maintain product inventory and manually reconcile externally paid customer orders.

## ADDED Requirements

### Requirement: Protected administration
The system SHALL require a configured admin password for access to product mutations, uploads, customer details, and order management. Login SHALL be rate limited and state-changing browser requests SHALL be protected against cross-site submission.

#### Scenario: Guest attempts product mutation
- **WHEN** an unauthenticated visitor submits a product
- **THEN** the system rejects the request without changing data

### Requirement: Product and media management
The administrator SHALL create and edit product name, description, unique product ID, US-dollar price, available quantity, and multiple image/video attachments. The system SHALL validate media content and size and preserve data across restarts.

#### Scenario: Invalid upload
- **WHEN** an administrator uploads an unsupported or oversized file
- **THEN** the system rejects the upload with an explicit error

#### Scenario: Duplicate product ID
- **WHEN** an administrator saves a product ID already assigned to another product
- **THEN** the system rejects the conflicting save

#### Scenario: Stock changes during editing
- **WHEN** a guest reserves inventory while an administrator is editing a product
- **THEN** the stale administrator save is rejected rather than undoing the reservation

### Requirement: Manual order reconciliation
The administrator SHALL view pending orders and customer details, approve payment manually, or cancel pending orders. Approval SHALL NOT reserve stock again. Cancellation SHALL restore reserved stock exactly once. Terminal orders SHALL reject conflicting transitions.

#### Scenario: Approve payment
- **WHEN** an administrator approves a pending order
- **THEN** its status becomes confirmed and available stock remains unchanged

#### Scenario: Repeated cancellation
- **WHEN** an administrator cancels an order and retries cancellation
- **THEN** stock is restored only once
