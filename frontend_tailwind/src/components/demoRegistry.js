// Maps each animation slug (unique across projects) to its demo component. This file is a server module,
// so it imports client demos by name rather than through an object.
import { demos as basicDemos } from "@/components/Demos";
import Spreadsheet from "@/components/Spreadsheet";
import FlameGraphDemo from "@/components/FlameGraph";
import {
  DataBarsDemo,
  ExpandDemo,
  FilterDemo,
  LiveDemo,
  LoadingDemo,
  RowsDemo,
  SortDemo,
} from "@/components/TableDemos";
import { AlertsDemo, AppLaunchDemo, DynamicIslandDemo, NotificationsDemo } from "@/components/ios/SystemDemos";
import { BottomSheetDemo, PushNavigationDemo } from "@/components/ios/NavigationDemos";
import { ChatDemo, ControlsDemo, PullToRefreshDemo, SwipeActionsDemo } from "@/components/ios/ListDemos";
import { AutoplayDemo, ChaptersDemo, MiniPlayerDemo, VideoPlayerDemo } from "@/components/video/PlayerDemos";
import { FilterChipsDemo, VerticalFeedDemo, VideoGridDemo } from "@/components/video/BrowseDemos";
import { LikeSubscribeDemo, LiveChatDemo } from "@/components/video/EngagementDemos";
import { ConvolutionDemo, MlpDemo } from "@/components/nn/LayerDemos";
import { CnnDemo, UNetDemo } from "@/components/nn/ArchitectureDemos";
import { BertDemo, GptDemo } from "@/components/nn/TransformerDemos";
import { HybridDemo, JepaDemo, MultimodalDemo, SparseMoeDemo } from "@/components/nn/ModernArchDemos";
import { System1Demo } from "@/components/nn/ClassifierDemos";
import { System2Demo } from "@/components/nn/ReasoningDemos";
import { AttentionDemo, RnnDemo } from "@/components/nn/SequenceDemos";
import { ConfusionMatrixDemo, MultiPrDemo, MultiRocDemo, PrecisionRecallDemo, RocDemo } from "@/components/nn/EvaluationDemos";
import { ColumnsDemo, DonutDemo, KpiDemo, LineDemo, LiveDemo as LiveChartDemo, MosaicDemo, RaceDemo, ScatterDemo, StackedDemo } from "@/components/charts/ChartDemos";

export const demos = {
  ...basicDemos,
  "table-rows": RowsDemo,
  "table-sort": SortDemo,
  "live-cells": LiveDemo,
  spreadsheet: Spreadsheet,
  "table-expand": ExpandDemo,
  "table-loading": LoadingDemo,
  "data-bars": DataBarsDemo,
  "table-filter": FilterDemo,
  "flame-graph": FlameGraphDemo,
  // iOS Animations
  "dynamic-island": DynamicIslandDemo,
  notifications: NotificationsDemo,
  "app-launch": AppLaunchDemo,
  alerts: AlertsDemo,
  "push-navigation": PushNavigationDemo,
  "bottom-sheet": BottomSheetDemo,
  "swipe-actions": SwipeActionsDemo,
  "pull-to-refresh": PullToRefreshDemo,
  controls: ControlsDemo,
  chat: ChatDemo,
  // Data Visualizations
  "chart-columns": ColumnsDemo,
  "chart-stacked": StackedDemo,
  "chart-race": RaceDemo,
  "chart-line": LineDemo,
  "chart-live": LiveChartDemo,
  "chart-donut": DonutDemo,
  "chart-scatter": ScatterDemo,
  "chart-mosaic": MosaicDemo,
  "chart-kpi": KpiDemo,
  // Video
  "video-player": VideoPlayerDemo,
  "video-chapters": ChaptersDemo,
  "mini-player": MiniPlayerDemo,
  "autoplay-next": AutoplayDemo,
  "video-grid": VideoGridDemo,
  "filter-chips": FilterChipsDemo,
  "vertical-feed": VerticalFeedDemo,
  "like-subscribe": LikeSubscribeDemo,
  "live-chat": LiveChatDemo,
  // Neural Networks
  "nn-mlp": MlpDemo,
  "nn-conv": ConvolutionDemo,
  "nn-cnn": CnnDemo,
  "nn-unet": UNetDemo,
  "nn-bert": BertDemo,
  "nn-gpt": GptDemo,
  "nn-multimodal": MultimodalDemo,
  "nn-sparse-moe": SparseMoeDemo,
  "nn-hybrid-moe": HybridDemo,
  "nn-jepa": JepaDemo,
  "nn-decision": System1Demo,
  "nn-reasoning": System2Demo,
  "nn-rnn": RnnDemo,
  "nn-attention": AttentionDemo,
  "nn-confusion": ConfusionMatrixDemo,
  "nn-roc": RocDemo,
  "nn-pr": PrecisionRecallDemo,
  "nn-roc-ovr": MultiRocDemo,
  "nn-pr-ovr": MultiPrDemo,
};
