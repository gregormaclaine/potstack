"use client";

import dynamic from "next/dynamic";

const PlayingGraph = dynamic(() => import("./PlayingGraph"), { ssr: false });

export default function PlayingGraphWrapper() {
  return <PlayingGraph />;
}
