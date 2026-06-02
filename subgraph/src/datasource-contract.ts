import { Bytes, dataSource, DataSourceTemplate, json, JSONValue, JSONValueKind, DataSourceContext, log } from "@graphprotocol/graph-ts"
import {
  ManifestPublished as ManifestPublishedEvent,
  ManifestUpdated as ManifestUpdatedEvent,
} from "../generated/DatasourceContract/DatasourceContract"
import {
  ChunkRecord,
  ManifestPublished,
  ManifestState,
  ManifestUpdated,
} from "../generated/schema"

export function handleManifestPublished(event: ManifestPublishedEvent): void {
  // 1. Save the raw immutable event
  let eventEntity = new ManifestPublished(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  );
  eventEntity.owner = event.params.owner;
  eventEntity.schemaId = event.params.schema_id;
  eventEntity.nameHash = event.params.name_hash;
  eventEntity.name = event.params.name;
  eventEntity.merkleRoot = event.params.merkle_root;
  eventEntity.manifestCid = event.params.manifest_cid;
  eventEntity.blockNumber = event.block.number;
  eventEntity.blockTimestamp = event.block.timestamp;
  eventEntity.transactionHash = event.transaction.hash;
  eventEntity.save();

  // 2. Update the mutable ManifestState entity
  let manifestId = event.params.schema_id.toHexString() + "-" + event.params.name_hash.toHexString();
  let manifest = ManifestState.load(manifestId);

  if (manifest == null) {
    manifest = new ManifestState(manifestId);
    manifest.owner = event.params.owner;
    manifest.schemaId = event.params.schema_id;
    manifest.nameHash = event.params.name_hash;
    manifest.name = event.params.name;
    manifest.version = 1;
  }

  manifest.manifestCid = event.params.manifest_cid;
  manifest.merkleRoot = event.params.merkle_root;
  manifest.updatedAt = event.block.timestamp;
  manifest.save();

  // 3. Package state variables into a Context Engine bucket to pass down the tree layout
  let context = new DataSourceContext();
  context.setString("parentManifestId", manifestId);

  // Spawns a declarative IPFS file reader engine with context metadata attached
  DataSourceTemplate.createWithContext("ManifestJsonTemplate", [event.params.manifest_cid], context);
}

export function handleManifestUpdated(event: ManifestUpdatedEvent): void {
  // 1. Save the raw immutable event
  let eventEntity = new ManifestUpdated(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  );
  eventEntity.owner = event.params.owner;
  eventEntity.schemaId = event.params.schema_id;
  eventEntity.nameHash = event.params.name_hash;
  eventEntity.merkleRoot = event.params.merkle_root;
  eventEntity.manifestCid = event.params.manifest_cid;
  eventEntity.version = event.params.version;
  eventEntity.blockNumber = event.block.number;
  eventEntity.blockTimestamp = event.block.timestamp;
  eventEntity.transactionHash = event.transaction.hash;
  eventEntity.save();

  // 2. Update the mutable ManifestState entity
  let manifestId = event.params.schema_id.toHexString() + "-" + event.params.name_hash.toHexString();
  let manifest = ManifestState.load(manifestId);

  if (manifest != null) {
    manifest.manifestCid = event.params.manifest_cid;
    manifest.merkleRoot = event.params.merkle_root;
    manifest.version = event.params.version.toI32();
    manifest.updatedAt = event.block.timestamp;
    manifest.save();

    // 3. Package state variables into a Context Engine bucket to pass down the tree layout
    let context = new DataSourceContext();
    context.setString("parentManifestId", manifestId);

    DataSourceTemplate.createWithContext("ManifestJsonTemplate", [event.params.manifest_cid], context);
  }
}

/**
 * IPFS File Parsing Engines for Dynamic Chunk Loading
 */
export function handleManifestJsonFile(content: Bytes): void {
  // Read the historical context passed from the smart contract layer
  let parentContext = dataSource.context();
  let parentManifestId = parentContext.getString("parentManifestId");

  let manifestObj = json.fromBytes(content).toObject();
  let entriesVal = manifestObj.get("entries");
  if (entriesVal == null || entriesVal.kind != JSONValueKind.ARRAY) return;

  let entriesArray = entriesVal.toArray();
  for (let i = 0; i < entriesArray.length; i++) {
    if (entriesArray[i].kind != JSONValueKind.OBJECT) continue;
    let entryObj = entriesArray[i].toObject();

    let fieldsVal = entryObj.get("fields");
    if (fieldsVal == null || fieldsVal.kind != JSONValueKind.OBJECT) continue;

    let fieldsObj = fieldsVal.toObject();
    let dataCidVal = fieldsObj.get("dataCid");
    if (dataCidVal == null || dataCidVal.kind != JSONValueKind.STRING) continue;

    // Deep copy context variables to forward along to our target data slices
    let chunkContext = new DataSourceContext();
    chunkContext.setString("parentManifestId", parentManifestId);

    // Trigger secondary template reading block passing the tracking ID forward
    DataSourceTemplate.createWithContext("ChunkRecordsTemplate", [dataCidVal.toString()], chunkContext);
  }
}

export function handleChunkRecords(content: Bytes): void {
  // Extract our lineage ID from the operational node instance context
  let recordContext = dataSource.context();
  let parentManifestId = recordContext.getString("parentManifestId");

  // Parse the root chunk payload safely as a JSON array
  let jsonResult = json.try_fromBytes(content);
  if (jsonResult.isError || jsonResult.value.kind != JSONValueKind.ARRAY) {
    log.error("Failed to parse chunk data: Content is not a valid JSON array", []);
    return;
  }

  let recordsArray = jsonResult.value.toArray();

  // Iterate through each ManifestEntry array item in this chunk slice
  for (let i = 0; i < recordsArray.length; i++) {
    if (recordsArray[i].kind != JSONValueKind.OBJECT) continue;
    let entryObj = recordsArray[i].toObject();

    // Extract the unique record key identity name
    let nameVal = entryObj.get("name");
    if (nameVal == null || nameVal.kind != JSONValueKind.STRING) continue;
    let recordName = nameVal.toString();

    // Extract the custom dynamic properties mappings payload
    let fieldsVal = entryObj.get("fields");
    if (fieldsVal == null || fieldsVal.kind != JSONValueKind.OBJECT) continue;

    let uniqueRecordId = parentManifestId + "-" + recordName;
    let recordEntity = new ChunkRecord(uniqueRecordId);

    // Assign parent entity reference to satisfy the strict relational constraint
    recordEntity.manifestState = parentManifestId;

    // Convert the fields object into a raw string using our custom WebAssembly stringifier helper
    recordEntity.rawFields = stringifyJsonValue(fieldsVal);

    // Save the fully validated record entity into the local database partition
    recordEntity.save();
  }
}

/**
 * Custom recursive JSON Stringifier Helper for AssemblyScript
 * Safely rebuilds raw JSON payloads from internal Graph-ts structures
 */
function stringifyJsonValue(value: JSONValue): string {
  if (value.kind == JSONValueKind.NULL) {
    return "null";
  } else if (value.kind == JSONValueKind.BOOL) {
    return value.toBool() ? "true" : "false";
  } else if (value.kind == JSONValueKind.NUMBER) {
    return value.toF64().toString();
  } else if (value.kind == JSONValueKind.STRING) {
    return '"' + value.toString() + '"';
  } else if (value.kind == JSONValueKind.ARRAY) {
    let arr = value.toArray();
    let result = "[";
    for (let i = 0; i < arr.length; i++) {
      result += stringifyJsonValue(arr[i]);
      if (i < arr.length - 1) result += ",";
    }
    result += "]";
    return result;
  } else if (value.kind == JSONValueKind.OBJECT) {
    let obj = value.toObject();
    let result = "{";
    let entries = obj.entries;
    for (let i = 0; i < entries.length; i++) {
      result += '"' + entries[i].key + '":' + stringifyJsonValue(entries[i].value);
      if (i < entries.length - 1) result += ",";
    }
    result += "}";
    return result;
  }
  return "";
}