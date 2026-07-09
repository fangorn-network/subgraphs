import {
  ManifestPublished as ManifestPublishedEvent,
  ManifestUpdated as ManifestUpdatedEvent,
} from "../generated/templates/Bucket/Bucket"
import {
  ManifestPublished,
  ManifestState,
  ManifestUpdated,
} from "../generated/schema"
import { BigInt } from "@graphprotocol/graph-ts"

export function handleManifestPublished(event: ManifestPublishedEvent): void {
  // 1. Save the raw immutable event
  let eventEntity = new ManifestPublished(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  )
  
  // Note: Since 'owner' isn't in the event payload, we track the transaction sender
  eventEntity.owner = event.transaction.from 
  eventEntity.schemaId = event.params.schema_id
  eventEntity.nameHash = event.params.name_hash
  eventEntity.name = event.params.name
  eventEntity.merkleRoot = event.params.merkle_root
  eventEntity.manifestCid = event.params.manifest_cid
  eventEntity.blockNumber = event.block.number
  eventEntity.blockTimestamp = event.block.timestamp
  eventEntity.transactionHash = event.transaction.hash
  eventEntity.save()

  // 2. Update the mutable ManifestState entity
  let manifestId = event.params.schema_id.toHexString() + "-" + event.params.name_hash.toHexString()
  let manifest = ManifestState.load(manifestId)

  if (manifest == null) {
    manifest = new ManifestState(manifestId)
    manifest.owner = event.transaction.from
    manifest.schemaId = event.params.schema_id
    manifest.nameHash = event.params.name_hash
    manifest.name = event.params.name
    manifest.version = BigInt.fromI32(1)
  }

  manifest.manifestCid = event.params.manifest_cid
  manifest.merkleRoot = event.params.merkle_root
  manifest.updatedAt = event.block.timestamp
  manifest.blockNumber = event.block.number
  manifest.transactionHash = event.transaction.hash
  manifest.save()
}

export function handleManifestUpdated(event: ManifestUpdatedEvent): void {
  // 1. Save the raw immutable event
  let eventEntity = new ManifestUpdated(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  )
  
  eventEntity.owner = event.transaction.from
  eventEntity.schemaId = event.params.schema_id
  eventEntity.nameHash = event.params.name_hash
  eventEntity.merkleRoot = event.params.merkle_root
  eventEntity.manifestCid = event.params.manifest_cid
  eventEntity.version = event.params.version // Convert uint64 cleanly to BigInt
  eventEntity.blockNumber = event.block.number
  eventEntity.blockTimestamp = event.block.timestamp
  eventEntity.transactionHash = event.transaction.hash
  eventEntity.save()

  // 2. Update the mutable ManifestState entity
  let manifestId = event.params.schema_id.toHexString() + "-" + event.params.name_hash.toHexString()
  let manifest = ManifestState.load(manifestId)

  if (manifest != null) {
    manifest.manifestCid = event.params.manifest_cid
    manifest.merkleRoot = event.params.merkle_root
    manifest.version = event.params.version
    manifest.updatedAt = event.block.timestamp
    manifest.blockNumber = event.block.number
    manifest.transactionHash = event.transaction.hash
    manifest.save()
  }
}