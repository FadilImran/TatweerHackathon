terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
provider "aws" {
  region = "me-central-1"
}
variable "environment" {
  type = string
  validation {
    condition = contains(["staging", "production"], var.environment)
    error_message = "Choose staging or production."
  }
}
variable "private_subnet_ids" { type = list(string) }
variable "database_security_group_id" { type = string }
variable "redis_security_group_id" { type = string }
locals {
  name = "riwaq-${var.environment}"
}
resource "aws_kms_key" "app" {
  description = local.name
  enable_key_rotation = true
  deletion_window_in_days = 30
}
resource "aws_s3_bucket" "private" {
  bucket_prefix = "${local.name}-private-"
}
resource "aws_s3_bucket_public_access_block" "deny" {
  bucket = aws_s3_bucket.private.id
  block_public_acls = true
  block_public_policy = true
  ignore_public_acls = true
  restrict_public_buckets = true
}
resource "aws_s3_bucket_lifecycle_configuration" "retention" {
  bucket = aws_s3_bucket.private.id
  dynamic "rule" {
    for_each = { scans = 30, reports = 1 }
    content {
      id = rule.key
      status = "Enabled"
      filter { prefix = "${rule.key}/" }
      expiration { days = rule.value }
    }
  }
}
resource "aws_db_subnet_group" "private" {
  name = local.name
  subnet_ids = var.private_subnet_ids
}
resource "aws_db_instance" "app" {
  identifier = local.name
  db_name = "riwaq"
  engine = "postgres"
  engine_version = "16"
  instance_class = "db.t4g.medium"
  allocated_storage = 30
  username = "riwaq_owner"
  manage_master_user_password = true
  storage_encrypted = true
  publicly_accessible = false
  multi_az = var.environment == "production"
  deletion_protection = true
  backup_retention_period = 14
  final_snapshot_identifier = "${local.name}-final"
  db_subnet_group_name = aws_db_subnet_group.private.name
  vpc_security_group_ids = [var.database_security_group_id]
}
resource "aws_elasticache_subnet_group" "private" {
  name = local.name
  subnet_ids = var.private_subnet_ids
}
resource "aws_elasticache_replication_group" "queue" {
  replication_group_id = local.name
  description = "Riwaq queues and weather cache"
  engine = "redis"
  engine_version = "7.1"
  node_type = "cache.t4g.small"
  num_cache_clusters = 2
  automatic_failover_enabled = true
  transit_encryption_enabled = true
  at_rest_encryption_enabled = true
  subnet_group_name = aws_elasticache_subnet_group.private.name
  security_group_ids = [var.redis_security_group_id]
}
resource "aws_ecs_cluster" "services" {
  name = local.name
}
output "bucket" { value = aws_s3_bucket.private.id }
output "kms_key" { value = aws_kms_key.app.arn }
output "database" { value = aws_db_instance.app.endpoint }
output "redis" { value = aws_elasticache_replication_group.queue.primary_endpoint_address }
