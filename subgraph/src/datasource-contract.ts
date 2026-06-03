import {
  ManifestPublished as ManifestPublishedEvent,
  ManifestUpdated as ManifestUpdatedEvent,
} from "../generated/DatasourceContract/DatasourceContract"
import {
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

  // 2. Update the mutable ManifestState entity — canonical pointer to current manifest CID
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
  }
}