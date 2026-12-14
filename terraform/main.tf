terraform {
  required_version = ">= 1.17, < 2.0"

  required_providers {
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 3.0"
    }
  }
}

provider "kubernetes" {
  config_path    = pathexpand("~/.kube/polaris-kind.yaml")
  config_context = "kind-polaris"
}

resource "kubernetes_namespace_v1" "test" {
  metadata {
    name = "polaris-terraform"
  }
}

locals {
  labels = { app = "polaris" }
}

resource "kubernetes_deployment_v1" "polaris" {
  metadata {
    name      = "polaris"
    namespace = kubernetes_namespace_v1.test.metadata[0].name
  }

  spec {
    replicas = 1
    selector {
      match_labels = local.labels
    }
    template {
      metadata {
        labels = local.labels
      }
      spec {
        container {
          name              = "polaris"
          image             = "polaris:ci-patched"
          image_pull_policy = "Never"
          port {
            name           = "http"
            container_port = 3000
          }
          readiness_probe {
            http_get {
              path = "/dashboard"
              port = "http"
            }
            period_seconds  = 5
            timeout_seconds = 3
          }
        }
      }
    }
  }
}

resource "kubernetes_service_v1" "polaris" {
  metadata {
    name      = "polaris"
    namespace = kubernetes_namespace_v1.test.metadata[0].name
  }
  spec {
    type     = "ClusterIP"
    selector = local.labels
    port {
      port        = 80
      target_port = "http"
    }
  }
}
