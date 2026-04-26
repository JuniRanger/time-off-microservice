# ACTION: Structural refactor and separation of concerns

Act as a Senior Software Architect. I need to reorganize the project to comply with a strict and clean N-layer architecture. There are currently files mixing multiple classes, interfaces, and DTOs. You must apply the rule: "One file = one class/interface/type".

## 1. GOLDEN RULE
- It is FORBIDDEN to have more than one class, interface, or enum per file.
- Each element must live in its own file with a descriptive name (e.g., `create-user.dto.ts`).

## 2. TARGET FOLDER STRUCTURE
Move and split elements following this module-level hierarchy:
- **/dto/**: All Data Transfer Objects (e.g., `*-query.dto.ts`, `*-response.dto.ts`).
- **/entities/**: TypeORM entities only.
- **/common/types/**: Shared generic types (e.g., `paginated-response.type.ts`).
- **/common/interfaces/**: Interfaces shared across multiple modules.
- **/common/enums/**: Global enums.

## 3. SPECIFIC ACTIONS
1. Scan current modules: [balance, requests, sync, hcm-client].
2. Extract any DTO, Interface, or Enum declared inside a Service or Entity file.
3. Create corresponding files in each module's `/dto` folder.
4. Update ALL import references in the project to point to new locations.
5. If a type is used in more than two modules, move it to `src/common/types/`.

## 4. QUALITY REVIEW
When finished, verify that:
- There are no orphan classes in unrelated file types.
- TypeScript compiler shows no "Module not found" errors.
- `.entity.ts` files contain only the entity class and TypeORM decorators.

Understood? Start by analyzing the current file state and propose the changes.