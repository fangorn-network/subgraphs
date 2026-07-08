import { PublisherRegistered as PublisherRegisteredEvent } from "../generated/PublisherRegistry/PublisherRegistry"
import { PublisherRegistered } from "../generated/schema"
import { Bucket as BucketTemplate } from "../generated/templates"

export function handlePublisherRegistered(event: PublisherRegisteredEvent): void {
  // 1. Create a unique ID for the event log entity (txHash + logIndex)
  let entity = new PublisherRegistered(
    event.transaction.hash.concatI32(event.logIndex.toI32())
  )

  // 2. Map the event parameters to your GraphQL schema fields
  entity.publisher = event.params.publisher
  entity.bucket = event.params.bucket

  // 3. Map blockchain metadata
  entity.blockNumber = event.block.number
  entity.blockTimestamp = event.block.timestamp
  entity.transactionHash = event.transaction.hash

  // 4. Save the entity to the Graph node store
  entity.save()

  // 5. CRITICAL STEP: Tell the Graph node to start listening to this 
  // specific bucket contract address using the "Bucket" template layout
  BucketTemplate.create(event.params.bucket)
}